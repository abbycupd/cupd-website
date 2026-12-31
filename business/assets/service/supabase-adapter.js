/* ==========================================================================
   Cupd. Business: SUPABASE ADAPTER (prepared, switched off)
   --------------------------------------------------------------------------
   The ONLY file on the website that knows the backend's function names and
   argument names. Pages call domain operations on CupdBizService (profileGet,
   teamList, treatsStatus, scan…); this file maps each one to the app repo's
   Postgres functions and Edge Functions, and turns the responses into the
   shapes the pages use (the same shapes the development fixtures return).

   Contract: /Users/abby/cupd-cafe-management/docs/business-loyalty/api-contract-v2.md (canonical),
   v2.5.2. A major version change means a new contract file: update this
   file to match.

   Not used until config.service.backend === 'supabase', supabase-js is
   vendored, and the page's CSP names the project (contract §15). Every call
   runs as the signed-in user with the PUBLIC ANON KEY only. No service-role
   key, no webhook secret, no Stripe secret, no admin_* calls. Entitlement
   is never taken from a redirect: billing pages poll business_treats_status.
   Nothing here holds a project URL or key: they come from config, and only
   once Abby approves connecting (preview branch first).
   ========================================================================== */
(function () {
  'use strict';

  var CONTRACT = '2.6.0';
  var FIELDS = ['description', 'story', 'website_url', 'socials', 'contact_email', 'contact_phone', 'coffee', 'dietary_options', 'amenities', 'opening_hours'];
  var TYPE_OUT = { redemption: 'redeem' };   // backend → website
  var TYPE_IN = { redeem: 'redemption' };    // website → backend

  function iso(t) { return t ? new Date(t).toISOString() : null; }
  /* Days are Europe/London (contract §3, §11.5): YYYY-MM-DD for that calendar day there. */
  var LONDON = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
  function day(t) { if (!t) return null; return LONDON.format(new Date(t)); }
  function arr(d, key) { return Array.isArray(d) ? d : (d && d[key]) || []; }
  /* §11.5: outside a live scan a card is a card_ref and staff are usernames. */
  function entry(e) {
    return { id: e.id, type: TYPE_OUT[e.type] || e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name || null, reverses_entry_id: e.reverses_entry_id || null,
      reason: e.reason || null, created_at: e.created_at, balance_after: e.balance_after, reversed: !!e.reversed, practice: !!e.practice,
      can_reverse: typeof e.can_reverse === 'boolean' ? e.can_reverse : undefined, source: e.source || (e.via === 'approval' ? 'wallet_pass' : e.via) || null, via: e.via || null,
      card_ref: e.card_ref || null,
      staff: e.staff ? { id: e.staff.user_id, username: e.staff.username } : null,
      location: { id: e.location_id, name: e.cafe_name } };
  }
  function describe(a) {
    var d = a.details; if (!d) return a.action;
    if (typeof d === 'string') return d;
    return a.action + ' ' + Object.keys(d).map(function (k) { return k + ': ' + d[k]; }).join(', ');
  }
  /* §7 (v2.3.0): fields are under `fields`, null when empty. Empty values are
     dropped so the pages hide empty sections. */
  function pickFields(d) {
    var f = d.fields || {}, o = {};
    FIELDS.forEach(function (k) { if (f[k] !== null && f[k] !== undefined) o[k] = f[k]; });
    return o;
  }
  /* content_status lists only HIDDEN items: { "<field>" | "media:<id>": {status, reason} }.
     Anything missing is visible. The pages want one entry per field. */
  function statusOf(d) {
    var cs = d.content_status || {}, o = {};
    FIELDS.forEach(function (k) {
      var v = cs[k];
      o[k] = v && v.status === 'hidden' ? { content_status: 'hidden', reason: v.reason || null } : { content_status: 'visible' };
    });
    return o;
  }
  /* v2.5.0 business_ledger p_card_ref: upper case, no leading #, exactly six
     letters or digits; otherwise null (no filter is sent). */
  function cardRef(v) {
    var s = String(v == null ? '' : v).trim().toUpperCase().replace(/^#/, '');
    return /^[A-Z0-9]{6}$/.test(s) ? s : null;
  }
  function media(x, cs) {
    var id = x.media_id || x.id, h = (cs || {})['media:' + id];
    var hidden = x.status === 'hidden' || !!(h && h.status === 'hidden');
    return { id: id, kind: x.kind, url: x.url || null, width: x.width || null, height: x.height || null, caption: x.caption || null, sort: x.sort || 0,
      file_name: x.file_name || null, content_status: hidden ? 'hidden' : 'visible', hidden_reason: hidden ? (x.reason || (h && h.reason) || null) : null };
  }
  /* §9: community stats come from the public profile. 1–4 come back null. */
  function statsOf(c) {
    if (!c) return null;
    return { rating: c.average_rating == null ? null : c.average_rating, rating_count: c.rating_count == null ? null : c.rating_count,
      cupds: c.cupds == null ? null : c.cupds, people: c.people == null ? null : c.people };
  }
  var USERNAME = /^[a-z0-9._]{3,20}$/;

  /* op → { fn, args(...), out(data) }. `out` adapts the response. */
  var MAP = {
    features: { fn: 'get_my_features', args: function () { return {}; } },
    /* v2.6.0: "<café> is verified" notices; dismissing hides them in the app too. */
    dismissNotice: { fn: 'business_notice_dismiss', args: function (id) { return { p_notice_id: id }; } },

    /* ---- the counter (§11.4: v1 names and inputs unchanged) ---- */
    scan:      { fn: 'loyalty_scan', args: function (code, loc) { return { p_code: code, p_location_id: loc }; } },
    addStamps: { fn: 'loyalty_add_stamps', args: function (s, n, key) { return { p_session_id: s, p_count: n, p_idempotency_key: key }; } },
    redeem:    { fn: 'loyalty_redeem_reward', args: function (s, r, key) { return { p_session_id: s, p_reward_id: r, p_idempotency_key: key }; } },
    reverse:   { fn: 'loyalty_reverse_entry', args: function (e, reason, key) { return { p_entry_id: e, p_reason: reason, p_idempotency_key: key }; } },
    // §3a: redeem from the Treats Card with phone approval (flag wallet_approval; each café opts in)
    requestApproval:  { fn: 'loyalty_request_redemption_approval', args: function (s, r, key) { return { p_session_id: s, p_reward_id: r, p_idempotency_key: key }; } },
    approvalStatus:   { fn: 'loyalty_redemption_request_status', args: function (id) { return { p_request_id: id }; } },
    completeApproval: { fn: 'loyalty_complete_approved_redemption', args: function (id, key) { return { p_request_id: id, p_idempotency_key: key }; } },
    setWalletApproval: { fn: 'loyalty_set_wallet_approval', args: function (b, on) { return { p_business_id: b, p_enabled: !!on }; } },
    redemptionReports: { fn: 'business_redemption_reports', args: function (b, status) { return { p_business_id: b, p_status: status || 'open' }; },
      out: function (d) { return { ok: true, reports: (d.reports || []).map(function (x) { var y = Object.assign({}, x); y.location_name = x.cafe_name || null; return y; }) }; } },
    issuePracticeCode: { fn: 'loyalty_issue_practice_code', args: function (loc) { return { p_location_id: loc }; } },
    resetPracticeCard: { fn: 'loyalty_reset_practice_card', args: function (loc, key) { return { p_location_id: loc, p_idempotency_key: key }; } },
    regenerateJoinCode: { fn: 'business_regenerate_join_code', args: function (loc) { return { p_location_id: loc }; } },
    /* t-14: the universal Cupd. code (CUPD:U1, in the app and on the Wallet
       pass). A scan only ever adds stamps; a customer new to the café, and
       every treat, are confirmed by the customer on their phone. t-16 makes
       loyalty_scan ask the same way. Both answer join_requested + prompt_id. */
    scanUniversal: { fn: 'loyalty_scan_universal', args: function (code, loc, src) { return { p_code: code, p_location_id: loc, p_source: src === 'wallet' ? 'wallet' : 'universal' }; } },
    universalAddStamps: { fn: 'loyalty_universal_add_stamps', args: function (s, n, key) { return { p_session_id: s, p_count: n, p_idempotency_key: key }; } },
    universalRequestRedeem: { fn: 'loyalty_universal_request_redeem', args: function (s, r, key) { return { p_session_id: s, p_reward_id: r, p_idempotency_key: key }; } },
    promptStatus: { fn: 'loyalty_prompt_status', args: function (id) { return { p_prompt_id: id }; } },


    /* ---- Treats activity and analytics (§11.5) ---- */
    ledger: { fn: 'business_ledger',
      args: function (b, f) { f = f || {};
        return { p_business_id: b, p_location_id: f.location_id || null, p_from: iso(f.from), p_to: iso(f.to),
          p_types: f.types ? f.types.map(function (t) { return TYPE_IN[t] || t; }) : null, p_staff_user_id: f.staff_user_id || null,
          p_card_ref: cardRef(f.card_ref), p_include_practice: !!f.include_practice, p_limit: Math.min(f.limit || 50, 100), p_before_id: f.cursor || null }; },
      out: function (d) { return { ok: true, entries: (d.entries || []).map(entry), total: null, next_cursor: d.next_before_id || null }; } },
    /* t-11: a member's own entries from the last 7 days (no activity.view_all needed). */
    myRecentActivity: { fn: 'business_my_recent_activity',
      args: function (b, limit) { return { p_business_id: b, p_limit: Math.min(limit || 20, 100) }; },
      out: function (d) { return { ok: true, entries: (d.entries || []).map(entry), total: null, next_cursor: null }; } },
    /* t-11 card design (spec v1). The server validates and returns the resolved design. */
    saveCardDesign: { fn: 'loyalty_save_card_design',
      args: function (b, design) { return { p_business_id: b, p_design: design }; },
      out: function (d) { return { ok: true, design: d.design || null }; } },
    recentActivity: { fn: 'business_ledger',
      args: function (b, limit) { return { p_business_id: b, p_limit: limit || 8 }; },
      out: function (d) { return { ok: true, entries: (d.entries || []).map(entry) }; } },
    auditEntries: { fn: 'business_audit_entries',
      args: function (b) { return { p_business_id: b, p_limit: 100 }; },
      out: function (d) { return { ok: true, entries: (d.entries || []).map(function (a) { return { id: a.id, action: a.action, detail: describe(a), actor: a.actor_username || 'Cupd.', created_at: a.created_at }; }) }; } },
    stats: { fn: 'business_loyalty_stats',
      args: function (b, f) { f = f || {}; return { p_business_id: b, p_location_id: f.location_id || null, p_from: day(f.from), p_to: day(f.to) }; },
      out: function (d) {
        var t = d.totals || {}, rc = t.reward_conversion || {};
        var nm = {}; (d.new_members_daily || []).forEach(function (x) { nm[x.day] = x.new_members; });
        return { ok: true, from: d.from, to: d.to,
          totals: { stamps_issued: t.stamps_issued, stamp_visits: t.stamp_visits, redemptions: t.redemptions, reversals: t.reversals,
            unique_customers: t.unique_customers, returning_customers: t.returning_customers, new_members: t.new_customers,
            members_total: t.members_total, outstanding_rewards: t.outstanding_rewards,
            reward_conversion_pct: rc.reached ? Math.round(100 * rc.redeemed / rc.reached) : null },
          daily: (d.daily || []).map(function (x) { var k = x.day || x.date; return { date: k, stamps: x.stamps || 0, visits: x.visits || 0, redemptions: x.redemptions || 0, new_members: nm[k] || 0 }; }),
          by_hour: d.by_hour || [], per_location: d.per_location || [],
          per_staff: d.staff ? d.staff.map(function (s) { return { staff: s.username || s.staff, stamps: s.stamps || 0, redemptions: s.redemptions || 0, reversals: s.reversals || 0 }; }) : null };
      } },
    /* §11.5: counts only. Dates YYYY-MM-DD, Europe/London, both inclusive. */
    treatsSummary: { fn: 'business_treats_summary',
      args: function (b, from, to) { return { p_business_id: b, p_from: day(from), p_to: day(to) }; },
      out: function (d) {
        var n = function (v) { return typeof v === 'number' ? v : null; };
        return { ok: true, from: d.from, to: d.to, members_total: n(d.members_total), new_members: n(d.new_members), active_members: n(d.active_members),
          lapsed_members: n(d.lapsed_members), rewards_ready: n(d.rewards_ready), redemptions: n(d.redemptions), stamps_issued: n(d.stamps_issued),
          progress_bands: (d.progress_bands || []).map(function (x) { return { band: String(x.band), cards: n(x.cards) }; }) };
      } },
    customerHistory: { fn: 'business_member_history',
      args: function (b, ref) { return { p_business_id: b, p_card_ref: String(ref || '').trim().toUpperCase().replace(/^#/, ''), p_limit: 50 }; },
      out: function (d) { var c = d.card || {};
        return { ok: true, card_ref: d.card_ref, rewards: d.rewards || [],
          card: { balance: c.balance, lifetime_stamps: c.lifetime_stamps, lifetime_redemptions: c.lifetime_redemptions, joined: c.joined_at || c.joined },
          entries: (d.entries || []).map(function (e) { return { id: e.id, type: TYPE_OUT[e.type] || e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name, reversed: !!e.reversed, created_at: e.created_at, staff_username: e.staff_username || (e.staff && e.staff.username) || null }; }) }; } },

    /* ---- team (§5) ---- */
    inviteByEmail:    { fn: 'business_invite_by_email', args: function (b, email, role) { return { p_business_id: b, p_email: email, p_role: role }; } },
    resendInvitation: { fn: 'business_resend_invitation', args: function (id) { return { p_invitation_id: id }; } },
    revokeInvitation: { fn: 'business_revoke_invitation', args: function (id) { return { p_invitation_id: id }; } },
    setMemberRole:    { fn: 'business_set_member_role', args: function (m, role) { return { p_member_id: m, p_role: role }; } },
    removeMember:     { fn: 'business_remove_member', args: function (m) { return { p_member_id: m }; } },
    invitationPreview: { fn: 'invitation_preview', args: function (t) { return { p_token: t }; } },
    invitationAccept:  { fn: 'invitation_accept', args: function (t) { return { p_token: t }; } },
    invitationDecline: { fn: 'invitation_decline', args: function (t) { return { p_token: t }; } },
    invitationAcceptMine:  { fn: 'invitation_accept_mine', args: function (id) { return { p_invitation_id: id }; } },
    invitationDeclineMine: { fn: 'invitation_decline_mine', args: function (id) { return { p_invitation_id: id }; } },

    /* ---- claims (§6) ---- */
    cafeSearch: { fn: 'cafe_search', args: function (q) { return { p_query: String(q || '').trim(), p_limit: 20 }; } },
    myClaims: { fn: 'get_my_cafe_claims', args: function () { return {}; },
      out: function (d) { return { ok: true, claims: arr(d, 'claims') }; } },
    /* §6 evidence (v2.3.0): private bucket claim-evidence; nobody but the reviewer can read it. */
    claimEvidenceBegin:  { fn: 'claim_evidence_begin_upload', args: function (claim, mime, bytes, name) { return { p_claim_id: claim, p_mime: mime, p_bytes: bytes, p_file_name: name ? String(name).slice(0, 200) : null }; } },
    claimEvidenceFinish: { fn: 'claim_evidence_finish', args: function (id) { return { p_evidence_id: id }; } },
    claimEvidenceList:   { fn: 'claim_evidence_list', args: function (claim) { return { p_claim_id: claim }; },
      out: function (d) { return { ok: true, files: arr(d, 'files').map(function (x) { return { evidence_id: x.evidence_id, file_name: x.file_name, mime: x.mime, bytes: x.bytes, uploaded_at: x.uploaded_at }; }) }; } },
    /* §2: signed-out callers may use it. */
    isUsernameAvailable: { fn: 'is_username_available', args: function (u) { return { p_username: String(u || '').trim().toLowerCase() }; },
      out: function (d) { return { ok: true, available: d === true || !!(d && d.available) }; } },

    /* ---- profile, media, public profile, insights (§7–9a) ---- */
    profileSave: { fn: 'cafe_profile_save', args: function (c, fields, v) { return { p_cafe_id: c, p_fields: fields, p_expected_version: v }; } },
    profileHistory: { fn: 'cafe_profile_history', args: function (c, limit) { return { p_cafe_id: c, p_limit: Math.min(limit || 50, 50) }; },
      out: function (d) { return { ok: true, revisions: arr(d, 'revisions') }; } },
    mediaBegin:  { fn: 'cafe_media_begin_upload', args: function (c, kind, mime, bytes) { return { p_cafe_id: c, p_kind: kind, p_mime: mime, p_bytes: bytes }; } },
    mediaFinish: { fn: 'cafe_media_finish', args: function (id, w, h) { return { p_media_id: id, p_width: w || null, p_height: h || null }; } },
    mediaUpdate: { fn: 'cafe_media_update', args: function (id, caption, sort) { return { p_media_id: id, p_caption: caption === undefined ? null : caption, p_sort: typeof sort === 'number' ? sort : null }; } },
    mediaRemove: { fn: 'cafe_media_remove', args: function (id) { return { p_media_id: id }; } },
    cafePublicProfile: { fn: 'get_cafe_public_profile', args: function (c) { return { p_cafe_id: c }; },
      out: function (d) { var o = Object.assign({}, d); o.ok = true; o.media = (d.media || []).map(function (x) { return media(x); }); o.stats = statsOf(d.community); return o; } },
    cafeInsights: { fn: 'cafe_insights', args: function (c, from, to) {
      var t = to ? new Date(to) : new Date(), f = from ? new Date(from) : new Date(t.getTime() - 27 * 864e5);
      return { p_cafe_id: c, p_from: day(f), p_to: day(t) }; } },

    /* ---- Treats status (§11.1); checkout and portal are Edge Functions below ---- */
    treatsStatus: { fn: 'business_treats_status', args: function (b) { return { p_business_id: b }; } },
  };

  function create(cfg) {
    var client = null;
    function ready() {
      if (!cfg.url || !cfg.anonKey) return false;
      if (!window.supabase || !window.supabase.createClient) return false;
      if (!client) client = window.supabase.createClient(cfg.url, cfg.anonKey);
      return true;
    }
    /* §3: a raised error's message is the code; a refusal is {ok:false, code}. */
    function rpc(fn, args) {
      return client.rpc(fn, args).then(function (r) {
        // A function this backend doesn't have yet (e.g. the Treats pilot
        // bundle installs only part of §11): a quiet 'not_available', so the
        // page hides that control instead of showing an error.
        if (r.error && (r.error.code === 'PGRST202' || r.error.code === '42883')) return { ok: false, code: 'not_available' };
        if (r.error) return { ok: false, code: /^[a-z_]+$/.test(r.error.message || '') ? r.error.message : 'server_error' };
        return { ok: true, data: r.data };
      }, function () { return { ok: false, code: 'network_error' }; });
    }
    function call(op, argv) {
      var m = MAP[op];
      return rpc(m.fn, m.args.apply(null, argv)).then(function (r) {
        if (!r.ok) return r;
        var d = r.data;
        if (d && typeof d === 'object' && d.ok === false) return d;      // a refusal
        return m.out ? m.out(d) : (d && typeof d === 'object' && !Array.isArray(d) ? Object.assign({ ok: true }, d) : { ok: true, data: d });
      });
    }
    function off() { return { ok: false, code: 'not_configured' }; }
    var api = {};
    Object.keys(MAP).forEach(function (op) { api[op] = function () { return ready() ? call(op, arguments) : off(); }; });

    function authUser() { return client.auth.getUser().then(function (x) { return (x.data && x.data.user) || null; }); }

    /* get_my_cafe_memberships() → the page's "me" shape. One café = one business = one location. */
    var meCache = null;
    api.me = function () {
      if (!ready()) return off();
      return Promise.all([authUser(), rpc('get_my_cafe_memberships', {})]).then(function (x) {
        var u = x[0], r = x[1];
        if (!u) return { ok: false, code: 'not_signed_in' };
        if (!r.ok) return r;
        var d = r.data || {};
        if (d.ok === false) return d;
        meCache = d;
        var list = (d.memberships || []).map(function (m) {
          var t = m.treats || { enabled: false, state: 'none' };
          return { id: m.business_id, business_id: m.business_id, name: m.cafe_name, cafe_id: m.cafe_id, cafe_name: m.cafe_name, cafe_address: m.cafe_address, address: m.cafe_address,
            location_id: m.location_id, role: m.role, permissions: (m.permissions || []).slice(), treats: t,
            locations: [{ id: m.location_id, name: m.cafe_name, address: m.cafe_address, entitled: !!t.enabled, treats_state: t.state }],
            payment_problem: m.role === 'owner' && t.state === 'past_due' };
        });
        var md = u.user_metadata || {};
        return { ok: true, user: { id: u.id, email: u.email, name: md.display_name || md.username || u.email, username: md.username || null, email_confirmed: !!u.email_confirmed_at },
          businesses: list, memberships: list, invitations: d.invitations || [], invites: (d.invitations || []).length,
          notices: (d.notices || []).filter(function (n) { return n && n.notice_id; }) };
      });
    };

    /* §5: the list, plus which member is me (for "Leave"). */
    api.teamList = function (b) {
      if (!ready()) return off();
      return Promise.all([authUser(), call('_team', [b])]).then(function (x) {
        var u = x[0], r = x[1]; if (!r.ok) return r;
        var mine = (r.members || []).filter(function (m) { return u && m.user_id === u.id; })[0];
        r.me = mine ? mine.member_id : null; return r;
      });
    };
    MAP._team = { fn: 'business_list_team', args: function (b) { return { p_business_id: b }; } };

    /* §7 + §9 (v2.3.0): the editor's view, plus community stats from the
       public profile (cafe_profile_get has none). The pages want
       {fields, content_status per field, media, stats}. */
    api.profileGet = function (c) {
      if (!ready()) return off();
      return Promise.all([rpc('cafe_profile_get', { p_cafe_id: c }), rpc('get_cafe_public_profile', { p_cafe_id: c })]).then(function (x) {
        var r = x[0], pub = x[1];
        if (!r.ok) return r;
        var d = r.data || {}; if (d.ok === false) return d;
        var pd = pub.ok && pub.data && pub.data.ok !== false ? pub.data : {};
        var m = ((meCache || {}).memberships || []).filter(function (y) { return y.cafe_id === c; })[0];
        return { ok: true, cafe_id: c, cafe_name: d.cafe_name || pd.cafe_name || (m && m.cafe_name) || null, cafe_address: d.cafe_address || pd.cafe_address || (m && m.cafe_address) || null,
          version: d.version, updated_at: d.updated_at || null, fields: pickFields(d), content_status: statusOf(d),
          media: (d.media || []).map(function (y) { return media(y, d.content_status); }), stats: statsOf(pd.community),
          can_media: m ? (m.permissions || []).indexOf('media.manage') !== -1 : false };
      });
    };
    /* v2.5.0: submit_cafe_claim returns claim_id. Older builds didn't, so if
       it's missing, read it back from get_my_cafe_claims. */
    api.submitClaim = function (cafe, name, email, note) {
      if (!ready()) return off();
      return call('_submitClaim', [cafe, name, email, note]).then(function (r) {
        if (!r.ok) return r;
        if (r.claim_id) return r;
        return call('myClaims', []).then(function (m) {
          var c = m.ok ? m.claims.filter(function (x) { return x.cafe_id === cafe && x.status === 'pending'; })[0] : null;
          r.claim_id = c ? c.claim_id : null; return r;
        });
      });
    };
    MAP._submitClaim = { fn: 'submit_cafe_claim', args: function (c, name, email, note) { return { p_cafe_id: c, p_business_name: name, p_business_email: email, p_note: note || null }; } };
    /* §6 step 2: the private claim-evidence bucket, at the path reserved by
       claim_evidence_begin_upload. Upload only: there is no read policy. */
    api.claimEvidenceUpload = function (path, file) {
      if (!ready()) return off();
      path = String(path || '');
      if (!/^[A-Za-z0-9_-][A-Za-z0-9/_\-.]*$/.test(path) || /\.\.|\/\//.test(path)) return { ok: false, code: 'server_error' };   // only a path the server reserved
      return client.storage.from('claim-evidence').upload(path, file, { contentType: file.type, upsert: false }).then(function (r) {
        return r.error ? { ok: false, code: 'upload_failed' } : { ok: true };
      }, function () { return { ok: false, code: 'network_error' }; });
    };
    /* §8 step 2. Storage accepts only the path reserved by mediaBegin. */
    api.mediaUpload = function (path, data, name) {
      if (!ready()) return off();
      var blob = data;
      if (typeof data === 'string' && data.indexOf('data:') === 0) {
        var mime = data.slice(5, data.indexOf(';')), bin = atob(data.split(',')[1]), a = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        blob = new Blob([a], { type: mime });
      }
      return client.storage.from('cafe-media').upload(path, blob, { contentType: blob.type, upsert: false }).then(function (r) {
        return r.error ? { ok: false, code: 'upload_failed' } : { ok: true };
      }, function () { return { ok: false, code: 'network_error' }; });
    };

    /* §11.0. Until the catalogue flag is on, show the configured price; currency always from the answer. */
    api.treatsPlan = function () {
      var p = ((window.CUPD_BUSINESS || {}).pricing || {}).plans || {}, t = p.treats || { amount: 1999 };
      var local = { ok: true, plan_code: 'treats', name: 'Cupd. Treats', price_minor: t.amount, currency: ((window.CUPD_BUSINESS || {}).pricing || {}).currency || 'GBP', interval: 'month', per_location: true, vat_inclusive: null, source: 'config' };
      if (!ready()) return local;
      return rpc('get_treats_plan', {}).then(function (r) { return r.ok && r.data && r.data.ok !== false ? Object.assign({ ok: true }, r.data) : local; });
    };
    /* §11.2 (v2.3.0): a refusal is non-2xx with {ok:false, code}. supabase-js v2
       gives data:null and a FunctionsHttpError: the body is on error.context. */
    function edgeError(err) {
      var ctx = err && err.context;
      if (!ctx || typeof ctx.json !== 'function') return Promise.resolve({ ok: false, code: err && err.name === 'FunctionsFetchError' ? 'network_error' : 'server_error' });
      return Promise.resolve(ctx.json()).then(function (b) {
        var c = b && b.code;
        return { ok: false, code: /^[a-z_]+$/.test(c || '') ? c : 'server_error', status: ctx.status || null };
      }, function () { return { ok: false, code: 'server_error' }; });
    }
    /* §11.2: Edge Functions as the signed-in user. Return URLs are built server-side. */
    function edge(name, b) {
      if (!ready()) return off();
      return client.functions.invoke(name, { body: { business_id: b } }).then(function (r) {
        if (r.error) return edgeError(r.error);
        var url = r.data && r.data.url;
        return url && /^https:\/\/(checkout|billing)\.stripe\.com\//.test(url) ? { ok: true, url: url } : { ok: false, code: 'server_error' };
      }, function () { return { ok: false, code: 'network_error' }; });
    }
    /* Best effort, never awaited by the scanner: a push to the customer about
       an open prompt (treats-prompt-push, t-17), and a Wallet pass refresh
       after a stamp, treat or undo (treats-wallet notify). Both run as the
       signed-in staff member; the server decides who, if anyone, gets one. */
    function nudge(name, body) {
      if (!ready()) return off();
      return client.functions.invoke(name, { body: body }).then(function (r) {
        return r.error ? { ok: false, code: 'not_sent' } : { ok: true, sent: !!(r.data && r.data.sent) };
      }, function () { return { ok: false, code: 'not_sent' }; });
    }
    api.promptPush = function (promptId) { return nudge('treats-prompt-push', { prompt_id: String(promptId || '') }); };
    api.walletNotify = function (cardId) { return nudge('treats-wallet', { action: 'notify', card_id: String(cardId || '') }); };
    api.treatsCheckout = function (b) { return edge('treats-checkout', b); };
    api.treatsPortal = function (b) { return edge('treats-portal', b); };
    /* The simulated Checkout and Portal pages only exist in the preview: the real ones are Stripe's. */
    ['checkoutSession', 'payCheckout', 'portalSetCancel', 'portalUpdateCard'].forEach(function (op) { api[op] = off; });

    /* §4 (v2.3.0): business_get_treats_setup, owner only (loyalty.configure).
       Replaces the deprecated v1 get_my_businesses, which this file never calls. */
    var setupCache = {};
    function setup(b) {
      return rpc('business_get_treats_setup', { p_business_id: b }).then(function (r) {
        if (!r.ok) return r;
        var d = r.data || {}; if (d.ok === false) return d;
        setupCache[b] = d;
        return { ok: true, program: d.program || null, locations: d.locations || [], design_icons: d.design_icons || null };
      });
    }
    api.programme = function (b) {
      if (!ready()) return off();
      /* t-11 reverses D8: the card has a design (colours, icon, wording).
         The logo is still the café profile's: locations[].logo_url from
         t-11, else the profile media; a failed profile read means no logo. */
      var m = ((meCache || {}).memberships || []).filter(function (y) { return y.business_id === b; })[0];
      var prof = m && m.cafe_id ? rpc('cafe_profile_get', { p_cafe_id: m.cafe_id }) : Promise.resolve({ ok: false });
      return Promise.all([setup(b), prof, api.treatsStatus(b)]).then(function (x) {
        var r = x[0], pr = x[1], ts = x[2];
        if (!r.ok) return r;
        var p = r.program, pd = pr.ok && pr.data ? pr.data : {};
        var lg = (pd.media || []).map(function (y) { return media(y, pd.content_status); })
          .filter(function (y) { return y.kind === 'logo' && y.content_status === 'visible' && y.url; })[0];
        var loc = (r.locations || [])[0] || {};
        if (loc.logo_url) lg = { url: loc.logo_url };
        return { ok: true,
          programme: p ? { id: p.program_id, name: p.name, stamps_required: p.stamps_required, max_stamps_per_visit: p.max_stamps_per_visit,
            cooldown_minutes: p.stamp_cooldown_minutes, daily_cap: p.daily_stamp_cap, status: p.status, terms: p.terms || '', eligible_purchases: p.eligible_purchases || '',
            wallet_approval: typeof p.wallet_approval_enabled === 'boolean' ? p.wallet_approval_enabled : undefined,
            design: p.design || null } : null,
          design_icons: r.design_icons,
          rewards: p ? (p.rewards || []).filter(function (w) { return w.status !== 'archived'; }).map(function (w) { return { id: w.reward_id, name: w.name, stamps_cost: w.stamps_cost }; }) : [],
          logo: lg ? lg.url : null,
          can_edit: true, treats_state: ts && ts.ok ? ts.state : 'none' };
      });
    };
    /* loyalty_save_program, then each reward. Not one transaction: if a
       reward fails, the programme is saved and the page says so. */
    api.saveProgramme = function (b, p) {
      if (!ready()) return off();
      var known = setupCache[b] ? Promise.resolve({ ok: true }) : setup(b);
      return known.then(function (k) {
        if (!k.ok) return k;
        return rpc('loyalty_save_program', { p_business_id: b, p_name: p.name, p_stamps_required: p.stamps_required, p_max_stamps_per_visit: p.max_stamps_per_visit,
          p_stamp_cooldown_minutes: p.cooldown_minutes, p_daily_stamp_cap: p.daily_cap, p_status: p.status, p_terms: p.terms || null, p_eligible_purchases: p.eligible_purchases || null });
      }).then(function (r) {
        if (!r.ok) return r;
        if (r.data && r.data.ok === false) return r.data;
        var pid = r.data.program_id;
        var before = ((setupCache[b] || {}).program || {}).rewards || [];
        var keep = p.rewards.map(function (x) { return x.id; });
        var ops = p.rewards.map(function (x) { return { p_program_id: pid, p_reward_id: x.id || null, p_name: x.name, p_stamps_cost: x.stamps_cost, p_status: 'active' }; })
          .concat(before.filter(function (x) { return keep.indexOf(x.reward_id) === -1; }).map(function (x) { return { p_program_id: pid, p_reward_id: x.reward_id, p_name: x.name, p_stamps_cost: x.stamps_cost, p_status: 'archived' }; }));
        return ops.reduce(function (prev, a) {
          return prev.then(function (res) { if (!res.ok) return res; return rpc('loyalty_save_reward', a).then(function (x) { return x.ok && x.data && x.data.ok === false ? x.data : x; }); });
        }, Promise.resolve({ ok: true })).then(function (res) { delete setupCache[b]; return res.ok ? { ok: true } : { ok: false, code: res.code, partial: 'programme_saved' }; });
      });
    };
    /* The join code is in business_get_treats_setup.locations. One café = one business = one location. */
    api.joinCode = function (loc) {
      if (!ready()) return off();
      var known = meCache ? Promise.resolve() : api.me();
      return known.then(function () {
        var m = ((meCache || {}).memberships || []).filter(function (x) { return x.location_id === loc; })[0];
        if (!m) return { ok: false, code: 'not_found' };
        return setup(m.business_id).then(function (r) {
          if (!r.ok) return r;
          var l = r.locations.filter(function (x) { return x.location_id === loc; })[0];
          return l ? { ok: true, join_code: l.join_code, cafe_name: l.cafe_name, business_name: l.cafe_name } : { ok: false, code: 'not_found' };
        });
      });
    };
    /* The set-up checklist is derived from the profile; this is only for old pages. */
    api.onboarding = function () { try { return { ok: true, state: JSON.parse(localStorage.getItem('cupd-biz-onboarding') || 'null') || { done: {} } }; } catch (e) { return { ok: true, state: { done: {} } }; } };
    api.saveOnboarding = function (s) { localStorage.setItem('cupd-biz-onboarding', JSON.stringify(s)); return { ok: true }; };

    /* ---- accounts (§2, §15): the existing Supabase Auth flows ---- */
    function origin() { return location.origin; }
    api.signIn = function (email, password) {
      if (!ready()) return off();
      return client.auth.signInWithPassword({ email: email, password: password }).then(function (r) {
        if (r.error) return { ok: false, code: /confirm/i.test(r.error.message || '') ? 'email_not_confirmed' : /rate|too many/i.test(r.error.message || '') ? 'rate_limited' : 'invalid_credentials' };
        meCache = null;
        return { ok: true, user: { id: r.data.user.id, email: r.data.user.email } };
      }, function () { return { ok: false, code: 'network_error' }; });
    };
    /* The destination is never put in the email link (§15.2): it waits in sessionStorage. */
    /* §2 (v2.3.0): username is optional, but if sent it must be valid, unique
       and unreserved or the whole sign-up fails, so it is checked first with
       is_username_available. Without one the trigger makes user_xxxxxxxx. */
    api.signUp = function (name, email, password, username) {
      if (!ready()) return off();
      var data = { display_name: String(name || '').trim() };
      var u = String(username || '').trim().toLowerCase();
      var check = Promise.resolve({ ok: true, available: true });
      if (u) {
        if (!USERNAME.test(u)) return { ok: false, code: 'invalid_username' };
        data.username = u;
        check = call('isUsernameAvailable', [u]);
      }
      return check.then(function (c) {
        if (!c.ok) return c;
        if (!c.available) return { ok: false, code: 'username_taken' };
        return client.auth.signUp({ email: String(email || '').trim(), password: password,
          options: { emailRedirectTo: origin() + '/cafes/confirm/', data: data } });
      }).then(function (r) {
        if (r.ok === false) return r;
        if (r.error) { var m = r.error.message || ''; return { ok: false, code: /password/i.test(m) ? 'weak_password' : /registered|exists/i.test(m) ? 'email_in_use' : /rate/i.test(m) ? 'rate_limited' : /database|username/i.test(m) ? 'username_taken' : 'invalid_email' }; }
        return { ok: true, confirmation_sent: !r.data.session, email: email };
      }, function () { return { ok: false, code: 'network_error' }; });
    };
    api.requestPasswordReset = function (email) {
      if (!ready()) return off();
      return client.auth.resetPasswordForEmail(String(email || '').trim(), { redirectTo: origin() + '/cafes/reset/' }).then(function (r) {
        return r.error && /rate/i.test(r.error.message || '') ? { ok: false, code: 'rate_limited' } : { ok: true };   // same answer whether or not the account exists
      }, function () { return { ok: false, code: 'network_error' }; });
    };
    api.updatePassword = function (password) {
      if (!ready()) return off();
      return client.auth.updateUser({ password: password }).then(function (r) { return r.error ? { ok: false, code: /session|auth/i.test(r.error.message || '') ? 'not_signed_in' : 'weak_password' } : { ok: true }; });
    };
    /* Contract v2.5.0 (Hide My Email): a person whose Cupd. account uses an
       Apple relay address can move it to the address an invitation went to.
       Supabase sends its own verification email; nothing changes until the
       link is opened. */
    api.changeEmail = function (email) {
      if (!ready()) return off();
      email = String(email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return { ok: false, code: 'invalid_email' };
      return client.auth.updateUser({ email: email }, { emailRedirectTo: origin() + '/cafes/confirm/' }).then(function (r) {
        if (!r.error) return { ok: true, email: email };
        var m = r.error.message || '';
        return { ok: false, code: /rate/i.test(m) ? 'rate_limited' : /registered|exists|already/i.test(m) ? 'email_in_use' : /session|auth/i.test(m) ? 'not_signed_in' : 'invalid_email' };
      }, function () { return { ok: false, code: 'network_error' }; });
    };
    /* Apple and Google, as in the app: the same Supabase Auth providers, so
       the same Cupd. account. Always returns to /business/login/, which
       finishes the sign-in and follows CupdNext (see oauth-buttons.js). */
    api.signInWithProvider = function (provider) {
      if (!ready()) return off();
      if (provider !== 'apple' && provider !== 'google') return { ok: false, code: 'server_error' };
      return client.auth.signInWithOAuth({ provider: provider, options: { redirectTo: origin() + '/business/login/' } }).then(function (r) {
        return r.error ? { ok: false, code: /rate/i.test(r.error.message || '') ? 'rate_limited' : 'server_error' } : { ok: true };
      }, function () { return { ok: false, code: 'network_error' }; });
    };
    /* Ends the session on Supabase (all of this account's refresh tokens).
       If that call fails (offline, server error), supabase-js keeps the
       stored session, so fall back to a local sign-out, which always
       removes it from this browser. */
    api.signOut = function () {
      meCache = null;
      if (!ready()) return { ok: true };
      function local() { return client.auth.signOut({ scope: 'local' }).then(function () { return { ok: true, local: true }; }, function () { return { ok: true, local: true }; }); }
      return client.auth.signOut().then(function (r) { return r && r.error ? local() : { ok: true }; }, local);
    };
    api.session = function () {
      if (!ready()) return { ok: true, user: null };
      return client.auth.getSession().then(function (r) { var u = r.data.session && r.data.session.user; return { ok: true, user: u ? { id: u.id, email: u.email } : null }; });
    };
    return api;
  }

  window.CupdBizSupabaseAdapter = { create: create, functions: MAP, contract: CONTRACT, fields: FIELDS };
})();
