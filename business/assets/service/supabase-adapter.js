/* ==========================================================================
   Cupd. Business: SUPABASE ADAPTER (prepared, switched off)
   --------------------------------------------------------------------------
   The ONLY file on the website that knows the backend's function names and
   argument names. Pages call domain operations on CupdBizService (profileGet,
   teamList, treatsStatus, scan…); this file maps each one to the app repo's
   Postgres functions and Edge Functions, and turns the responses into the
   shapes the pages use (the same shapes the development fixtures return).

   Contract: /Users/abby/cupd/docs/business-loyalty/api-contract-v2.md,
   v2.2.0. A major version change means a new contract file: update this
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

  var CONTRACT = '2.2.0';
  var FIELDS = ['description', 'story', 'website_url', 'socials', 'contact_email', 'contact_phone', 'coffee', 'dietary_options', 'amenities', 'opening_hours'];
  var TYPE_OUT = { redemption: 'redeem' };   // backend → website
  var TYPE_IN = { redeem: 'redemption' };    // website → backend

  function iso(t) { return t ? new Date(t).toISOString() : null; }
  function day(t) { if (!t) return null; var d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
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
  function pickFields(d) {
    if (d.fields) return d.fields;
    var o = {}; FIELDS.forEach(function (k) { if (k in d) o[k] = d[k]; }); return o;
  }
  function statusOf(d) {
    var cs = d.content_status || {}, o = {};
    FIELDS.forEach(function (k) {
      var v = cs[k];
      o[k] = v && typeof v === 'object' ? v : v === 'hidden' ? { content_status: 'hidden', reason: (d.hidden_reasons || {})[k] || null } : { content_status: 'visible' };
    });
    return o;
  }
  function media(x) {
    return { id: x.media_id || x.id, kind: x.kind, url: x.url || null, width: x.width || null, height: x.height || null, caption: x.caption || null, sort: x.sort || 0,
      file_name: x.file_name || null, content_status: x.content_status || 'visible', hidden_reason: x.hidden_reason || null };
  }

  /* op → { fn, args(...), out(data) }. `out` adapts the response. */
  var MAP = {
    features: { fn: 'get_my_features', args: function () { return {}; } },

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


    /* ---- Treats activity and analytics (§11.5) ---- */
    ledger: { fn: 'business_ledger',
      args: function (b, f) { f = f || {};
        return { p_business_id: b, p_location_id: f.location_id || null, p_from: iso(f.from), p_to: iso(f.to),
          p_types: f.types ? f.types.map(function (t) { return TYPE_IN[t] || t; }) : null, p_staff_user_id: f.staff_user_id || null,
          p_search: f.search || null, p_include_practice: !!f.include_practice, p_limit: Math.min(f.limit || 50, 100), p_before_id: f.cursor || null }; },
      out: function (d) { return { ok: true, entries: (d.entries || []).map(entry), total: null, next_cursor: d.next_before_id || null }; } },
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
    treatsSummary: { fn: 'business_treats_summary',
      args: function (b, from, to) { return { p_business_id: b, p_from: day(from), p_to: day(to) }; } },
    customerHistory: { fn: 'business_member_history',
      args: function (b, ref) { return { p_business_id: b, p_card_ref: String(ref || '').trim().toUpperCase().replace(/^#/, ''), p_limit: 50 }; },
      out: function (d) { var c = d.card || {};
        return { ok: true, card_ref: d.card_ref, rewards: d.rewards || [],
          card: { balance: c.balance, lifetime_stamps: c.lifetime_stamps, lifetime_redemptions: c.lifetime_redemptions, joined: c.joined_at || c.joined },
          entries: (d.entries || []).map(function (e) { return { id: e.id, type: TYPE_OUT[e.type] || e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name, reversed: !!e.reversed, created_at: e.created_at, staff_username: e.staff_username || (e.staff && e.staff.username) || null }; }) }; } },
    saveBrand: { fn: 'business_save_brand', args: function (b, x) { return { p_business_id: b, p_display_name: x.display_name, p_background: x.bg, p_foreground: x.fg, p_label: x.label }; } },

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
    submitClaim: { fn: 'submit_cafe_claim', args: function (c, name, email, note) { return { p_cafe_id: c, p_business_name: name, p_business_email: email, p_note: note || null }; } },
    myClaims: { fn: 'get_my_cafe_claims', args: function () { return {}; },
      out: function (d) { return { ok: true, claims: arr(d, 'claims') }; } },

    /* ---- profile, media, public profile, insights (§7–9a) ---- */
    profileSave: { fn: 'cafe_profile_save', args: function (c, fields, v) { return { p_cafe_id: c, p_fields: fields, p_expected_version: v }; } },
    profileHistory: { fn: 'cafe_profile_history', args: function (c, limit) { return { p_cafe_id: c, p_limit: Math.min(limit || 50, 50) }; },
      out: function (d) { return { ok: true, revisions: arr(d, 'revisions') }; } },
    mediaBegin:  { fn: 'cafe_media_begin_upload', args: function (c, kind, mime, bytes) { return { p_cafe_id: c, p_kind: kind, p_mime: mime, p_bytes: bytes }; } },
    mediaFinish: { fn: 'cafe_media_finish', args: function (id, w, h) { return { p_media_id: id, p_width: w || null, p_height: h || null }; } },
    mediaUpdate: { fn: 'cafe_media_update', args: function (id, caption, sort) { return { p_media_id: id, p_caption: caption === undefined ? null : caption, p_sort: typeof sort === 'number' ? sort : null }; } },
    mediaRemove: { fn: 'cafe_media_remove', args: function (id) { return { p_media_id: id }; } },
    cafePublicProfile: { fn: 'get_cafe_public_profile', args: function (c) { return { p_cafe_id: c }; },
      out: function (d) { var o = Object.assign({}, d); o.ok = true; o.media = (d.media || []).map(media); return o; } },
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
          businesses: list, memberships: list, invitations: d.invitations || [], invites: (d.invitations || []).length };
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

    /* §7: fields may come flat or under `fields`; the pages want {fields, content_status, media}. */
    api.profileGet = function (c) {
      if (!ready()) return off();
      return rpc('cafe_profile_get', { p_cafe_id: c }).then(function (r) {
        if (!r.ok) return r;
        var d = r.data || {}; if (d.ok === false) return d;
        var m = ((meCache || {}).memberships || []).filter(function (x) { return x.cafe_id === c; })[0];
        return { ok: true, cafe_id: c, cafe_name: d.cafe_name, cafe_address: d.cafe_address, version: d.version, fields: pickFields(d), content_status: statusOf(d),
          media: (d.media || []).map(media), stats: d.stats || null,
          can_media: m ? (m.permissions || []).indexOf('media.manage') !== -1 : true };
      });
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
    /* §11.2: Edge Functions as the signed-in user. Return URLs are built server-side. */
    function edge(name, b) {
      if (!ready()) return off();
      return client.functions.invoke(name, { body: { business_id: b } }).then(function (r) {
        if (r.error) { var c = r.data && r.data.code; return { ok: false, code: /^[a-z_]+$/.test(c || '') ? c : 'server_error' }; }
        var url = r.data && r.data.url;
        return url && /^https:\/\/(checkout|billing)\.stripe\.com\//.test(url) ? { ok: true, url: url } : { ok: false, code: 'server_error' };
      }, function () { return { ok: false, code: 'network_error' }; });
    }
    api.treatsCheckout = function (b) { return edge('treats-checkout', b); };
    api.treatsPortal = function (b) { return edge('treats-portal', b); };
    /* The simulated Checkout and Portal pages only exist in the preview: the real ones are Stripe's. */
    ['checkoutSession', 'payCheckout', 'portalSetCancel', 'portalUpdateCard'].forEach(function (op) { api[op] = off; });

    /* v1 reader (get_my_businesses) for the programme; owners only in v2 (loyalty.configure). */
    var v1 = null;
    function v1Membership(b) {
      return rpc('get_my_businesses', {}).then(function (r) {
        if (!r.ok) return r;
        v1 = r.data || {};
        return { ok: true, m: (v1.memberships || []).filter(function (x) { return x.business_id === b; })[0] || null };
      });
    }
    api.programme = function (b) {
      if (!ready()) return off();
      return Promise.all([v1Membership(b), rpc('business_get_brand', { p_business_id: b }), api.treatsStatus(b)]).then(function (x) {
        var r = x[0], br = x[1], ts = x[2];
        if (!r.ok) return r;
        var m = r.m; if (!m || m.role !== 'owner') return { ok: false, code: 'forbidden' };
        var p = m.program || null, brand = br.ok && br.data ? br.data : {};
        return { ok: true,
          programme: p ? { id: p.program_id || p.id, name: p.name, stamps_required: p.stamps_required, max_stamps_per_visit: p.max_stamps_per_visit,
            cooldown_minutes: p.stamp_cooldown_minutes, daily_cap: p.daily_stamp_cap, status: p.status, terms: p.terms || '', eligible_purchases: p.eligible_purchases || '',
            wallet_approval: typeof p.wallet_approval_enabled === 'boolean' ? p.wallet_approval_enabled : undefined } : null,
          rewards: p ? (p.rewards || []).filter(function (r) { return r.status !== 'archived'; }).map(function (r) { return { id: r.reward_id || r.id, name: r.name, stamps_cost: r.stamps_cost }; }) : [],
          brand: { display_name: brand.display_name, logo: brand.logo_url || null, bg: brand.background, fg: brand.foreground, label: brand.label },
          can_edit: true, treats_state: ts && ts.ok ? ts.state : 'none' };
      });
    };
    /* loyalty_save_program, then each reward. Not one transaction: if a
       reward fails, the programme is saved and the page says so. */
    api.saveProgramme = function (b, p) {
      if (!ready()) return off();
      return rpc('loyalty_save_program', { p_business_id: b, p_name: p.name, p_stamps_required: p.stamps_required, p_max_stamps_per_visit: p.max_stamps_per_visit,
        p_stamp_cooldown_minutes: p.cooldown_minutes, p_daily_stamp_cap: p.daily_cap, p_status: p.status, p_terms: p.terms || null, p_eligible_purchases: p.eligible_purchases || null })
        .then(function (r) {
          if (!r.ok) return r;
          if (r.data && r.data.ok === false) return r.data;
          var pid = r.data.program_id;
          var before = ((((v1 || {}).memberships || []).filter(function (x) { return x.business_id === b; })[0] || {}).program || {}).rewards || [];
          var keep = p.rewards.map(function (x) { return x.id; });
          var ops = p.rewards.map(function (x) { return { p_program_id: pid, p_reward_id: x.id || null, p_name: x.name, p_stamps_cost: x.stamps_cost, p_status: 'active' }; })
            .concat(before.filter(function (x) { return keep.indexOf(x.reward_id || x.id) === -1; }).map(function (x) { return { p_program_id: pid, p_reward_id: x.reward_id || x.id, p_name: x.name, p_stamps_cost: x.stamps_cost, p_status: 'archived' }; }));
          return ops.reduce(function (prev, a) {
            return prev.then(function (res) { if (!res.ok) return res; return rpc('loyalty_save_reward', a).then(function (x) { return x.ok && x.data && x.data.ok === false ? x.data : x; }); });
          }, Promise.resolve({ ok: true })).then(function (res) { return res.ok ? { ok: true } : { ok: false, code: res.code, partial: 'programme_saved' }; });
        });
    };
    /* The join code and the programme have no v2 reader yet (see docs/cafes/INTEGRATION.md,
       open questions): until there is one, they come from the v1 get_my_businesses. */
    api.joinCode = function (loc) {
      if (!ready()) return off();
      return rpc('get_my_businesses', {}).then(function (r) {
        if (!r.ok) return r;
        var hit = null;
        ((r.data || {}).memberships || []).forEach(function (m) { (m.locations || []).forEach(function (l) { if (l.location_id === loc) hit = { join_code: l.join_code, cafe_name: l.cafe_name, business_name: m.business_name }; }); });
        return hit ? { ok: true, join_code: hit.join_code, cafe_name: hit.cafe_name, business_name: hit.business_name } : { ok: false, code: 'not_found' };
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
    api.signUp = function (name, email, password) {
      if (!ready()) return off();
      return client.auth.signUp({ email: String(email || '').trim(), password: password,
        options: { emailRedirectTo: origin() + '/cafes/confirm/', data: { display_name: String(name || '').trim() } } }).then(function (r) {
        if (r.error) { var m = r.error.message || ''; return { ok: false, code: /password/i.test(m) ? 'weak_password' : /registered|exists/i.test(m) ? 'email_in_use' : /rate/i.test(m) ? 'rate_limited' : 'invalid_email' }; }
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
    api.signOut = function () { meCache = null; return ready() ? client.auth.signOut().then(function () { return { ok: true }; }) : { ok: true }; };
    api.session = function () {
      if (!ready()) return { ok: true, user: null };
      return client.auth.getSession().then(function (r) { var u = r.data.session && r.data.session.user; return { ok: true, user: u ? { id: u.id, email: u.email } : null }; });
    };
    return api;
  }

  window.CupdBizSupabaseAdapter = { create: create, functions: MAP, contract: CONTRACT, fields: FIELDS };
})();
