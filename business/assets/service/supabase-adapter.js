/* ==========================================================================
   Cupd. Business: SUPABASE ADAPTER (prepared, switched off)
   --------------------------------------------------------------------------
   The ONLY file on the website that knows the backend's function names and
   argument names. Pages call domain operations on CupdBizService (scan,
   addStamps, ledger, stats…); this file maps each one to the app repo's
   Postgres functions and turns the responses into the shapes the pages
   use (the same shapes the development fixtures return).

   Contract: /Users/abby/cupd/docs/business-loyalty/api-contract-v1.md,
   v1.0.0 (4 Dec 2026). Not applied to any Supabase project yet. A major
   version change means a new contract file: update this file to match.

   Not used until config.service.backend === 'supabase', a Supabase client
   is vendored, and the page's CSP allows the project URL. Every call runs
   as the signed-in user with the public anon key. No service-role key, no
   admin_*, billing_*, wallet_* or commercial_reserve_* calls (contract §7).
   ========================================================================== */
(function () {
  'use strict';

  var CONTRACT = '1.2.1';

  /* Roles → what the website shows. The server re-checks every call. */
  var PERMS = {
    owner: ['scan', 'dashboard', 'customers', 'analytics', 'ledger', 'ledger.reverse.any', 'staff', 'staff.managers', 'programme', 'programme.edit', 'subscription', 'audit'],
    manager: ['scan', 'dashboard', 'customers', 'analytics', 'ledger', 'ledger.reverse.any', 'staff', 'programme', 'programme.edit'],
    barista: ['scan', 'ledger.reverse.own'],
  };
  var TYPE_OUT = { redemption: 'redeem' };   // backend → website
  var TYPE_IN = { redeem: 'redemption' };    // website → backend

  function iso(t) { return t ? new Date(t).toISOString() : null; }
  function day(t) { if (!t) return null; var d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function entry(e) {
    return { id: e.id, type: TYPE_OUT[e.type] || e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name || null, reverses_entry_id: e.reverses_entry_id || null,
      reason: e.reason || null, created_at: e.created_at, balance_after: e.balance_after, reversed: !!e.reversed, practice: !!e.practice,
      can_reverse: typeof e.can_reverse === 'boolean' ? e.can_reverse : undefined, source: e.source || (e.via === 'approval' ? 'wallet_pass' : e.via) || null, via: e.via || null, card_id: e.card_id,   // v1.2.1: via = app_code|manual_code|wallet_pass|approval
      customer: e.customer ? { display_name: e.customer.display_name, username: e.customer.username } : { display_name: '—', username: '' },
      staff: e.staff ? { id: e.staff.user_id, name: e.staff.username } : null,
      location: { id: e.location_id, name: e.cafe_name } };
  }

  /* op → { fn, args(...), out(data, args) }. `out` adapts the response. */
  var MAP = {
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

    ledger: { fn: 'business_ledger',
      args: function (b, f) { f = f || {};
        return { p_business_id: b, p_location_id: f.location_id || null, p_from: iso(f.from), p_to: iso(f.to),
          p_types: f.types ? f.types.map(function (t) { return TYPE_IN[t] || t; }) : null, p_staff_user_id: f.staff_user_id || null,
          p_include_practice: !!f.include_practice, p_limit: Math.min(f.limit || 50, 100), p_before_id: f.cursor || null }; },
      out: function (d) { return { ok: true, entries: (d.entries || []).map(entry), total: null, next_cursor: d.next_before_id || null }; } },
    // The overview feed: the business-wide ledger's latest entries (owners and managers).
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
    customers: { fn: 'business_loyalty_members',
      args: function (b, f) { f = f || {}; return { p_business_id: b, p_location_id: f.location_id || null, p_search: f.search || null, p_filter: f.filter || 'all', p_limit: f.limit || 50, p_cursor: f.cursor || null }; },
      out: function (d) { return { ok: true, total: null, next_cursor: d.next_cursor || null, customers: (d.members || []).map(function (m) {
        return { card_id: m.card_id, display_name: m.customer.display_name, username: m.customer.username, balance: m.balance, visits: m.stamp_visits == null ? null : m.stamp_visits,
          last_visit: m.last_visit_at, joined: m.joined_at, reward_ready: !!m.reward_ready };
      }) }; } },
    customerHistory: { fn: 'business_member_history',
      args: function (b, card) { return { p_business_id: b, p_card_id: card, p_limit: 50 }; },
      out: function (d) { var c = d.card || {};
        return { ok: true, customer: c.customer || {}, rewards: [],
          card: { balance: c.balance, lifetime_stamps: c.lifetime_stamps, lifetime_redemptions: c.lifetime_redemptions, joined: c.joined_at },
          entries: (d.entries || []).map(function (e) { return { id: e.id, type: TYPE_OUT[e.type] || e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name, reversed: !!e.reversed, created_at: e.created_at, location: e.cafe_name, staff: e.staff_username || '—' }; }) }; } },
    saveBrand: { fn: 'business_save_brand', args: function (b, x) { return { p_business_id: b, p_display_name: x.display_name, p_background: x.bg, p_foreground: x.fg, p_label: x.label }; } },
    staff:        { fn: 'business_list_members', args: function (b) { return { p_business_id: b }; } },
    invite:       { fn: 'business_invite_member', args: function (b, email, role, loc) { return { p_business_id: b, p_email: email, p_role: role, p_location_id: loc || null }; } },
    updateMember: { fn: 'business_update_member', args: function (b, m, role, loc) { return { p_member_id: m, p_role: role, p_location_id: loc || null }; } },
    revokeMember: { fn: 'business_revoke_member', args: function (b, m) { return { p_member_id: m }; } },
    availability: { fn: 'commercial_plan_availability', args: function (code, n) { return { p_plan_code: code, p_locations: n || 1 }; } },
    myClaims: { fn: 'get_my_cafe_claims', args: function () { return {}; },
      out: function (d) { return { ok: true, claims: (d || []).map(function (c) { return { id: c.claim_id, cafe_id: c.cafe_id, cafe_name: c.cafe_name, address: c.cafe_address, status: c.status, business_id: c.business_id }; }) }; } },
  };
  function describe(a) {
    var d = a.details; if (!d) return a.action;
    if (typeof d === 'string') return d;
    return a.action + ' ' + Object.keys(d).map(function (k) { return k + ': ' + d[k]; }).join(', ');
  }

  function create(cfg) {
    var client = null;
    function ready() {
      if (!cfg.url || !cfg.anonKey) return false;
      if (!window.supabase || !window.supabase.createClient) return false;
      if (!client) client = window.supabase.createClient(cfg.url, cfg.anonKey);
      return true;
    }
    function rpc(fn, args) {
      return client.rpc(fn, args).then(function (r) {
        // Raised errors: the Postgres message is the code (contract §1).
        if (r.error) return { ok: false, code: /^[a-z_]+$/.test(r.error.message || '') ? r.error.message : 'server_error' };
        return { ok: true, data: r.data };
      });
    }
    function call(op, argv) {
      var m = MAP[op];
      return rpc(m.fn, m.args.apply(null, argv)).then(function (r) {
        if (!r.ok) return r;
        var d = r.data;
        if (d && typeof d === 'object' && d.ok === false) return d;      // a refusal
        return m.out ? m.out(d) : (d && typeof d === 'object' && !Array.isArray(d) ? d : { ok: true, data: d });
      });
    }

    var api = {};
    Object.keys(MAP).forEach(function (op) { api[op] = function () { return ready() ? call(op, arguments) : { ok: false, code: 'not_configured' }; }; });

    /* get_my_businesses() → the page's "me" shape */
    var meCache = null;
    api.me = function () {
      if (!ready()) return { ok: false, code: 'not_configured' };
      return Promise.all([client.auth.getUser(), rpc('get_my_businesses', {})]).then(function (x) {
        var u = x[0].data && x[0].data.user, r = x[1];
        if (!u) return { ok: false, code: 'not_signed_in' };
        if (!r.ok) return r;
        var d = r.data || {};
        meCache = d;
        return { ok: true, user: { id: u.id, email: u.email, name: (u.user_metadata && u.user_metadata.username) || u.email },
          invites: (d.invites || []).length,
          businesses: (d.memberships || []).map(function (m) {
            return { id: m.business_id, name: m.business_name, role: m.role, permissions: (PERMS[m.role] || []).slice(), location_scope: m.location_id || null,
              locations: (m.locations || []).map(function (l) { return { id: l.location_id, name: l.cafe_name, address: l.cafe_address, entitled: !!l.loyalty_enabled, join_code: l.join_code }; }),
              // v1.1: subscription and manual_access are filled for owners (billing.view) only; null for everyone else.
              plan_code: m.subscription ? m.subscription.plan_code : null,
              subscription_status: m.subscription ? m.subscription.status : null,
              access_until: (m.manual_access || []).map(function (g) { return g.expires_at; }).sort().pop() || null,
              programme_status: m.program ? m.program.status : 'none' };
          }) };
      });
    };
    function membership(b) { return ((meCache || {}).memberships || []).filter(function (m) { return m.business_id === b; })[0]; }

    /* The programme has no reader of its own: it comes with get_my_businesses. */
    api.programme = function (b) {
      if (!ready()) return { ok: false, code: 'not_configured' };
      return api.me().then(function (me) {
        if (!me.ok) return me;
        var m = membership(b); if (!m) return { ok: false, code: 'forbidden' };
        return rpc('business_get_brand', { p_business_id: b }).then(function (br) {
          var p = m.program || null, brand = br.ok && br.data ? br.data : {};
          return { ok: true,
            programme: p ? { id: p.program_id || p.id, name: p.name, stamps_required: p.stamps_required, max_stamps_per_visit: p.max_stamps_per_visit,
              cooldown_minutes: p.stamp_cooldown_minutes, daily_cap: p.daily_stamp_cap, status: p.status, terms: p.terms || '', eligible_purchases: p.eligible_purchases || '',
              // v1.2.1: always present when there is a programme
              wallet_approval: typeof p.wallet_approval_enabled === 'boolean' ? p.wallet_approval_enabled : undefined } : null,
            rewards: p ? (p.rewards || []).filter(function (r) { return r.status !== 'archived'; }).map(function (r) { return { id: r.reward_id || r.id, name: r.name, stamps_cost: r.stamps_cost }; }) : [],
            brand: { display_name: brand.display_name, logo: brand.logo_url || null, bg: brand.background, fg: brand.foreground, label: brand.label },
            locations: (m.locations || []).map(function (l) { return { id: l.location_id, name: l.cafe_name, entitled: !!l.loyalty_enabled }; }),
            can_edit: (m.role === 'owner' || m.role === 'manager') && !m.location_id };
        });
      });
    };
    /* loyalty_save_program, then each reward. Not one transaction: if a
       reward fails, the programme is saved and the page says so. */
    api.saveProgramme = function (b, p) {
      if (!ready()) return { ok: false, code: 'not_configured' };
      return rpc('loyalty_save_program', { p_business_id: b, p_name: p.name, p_stamps_required: p.stamps_required, p_max_stamps_per_visit: p.max_stamps_per_visit,
        p_stamp_cooldown_minutes: p.cooldown_minutes, p_daily_stamp_cap: p.daily_cap, p_status: p.status, p_terms: p.terms || null, p_eligible_purchases: p.eligible_purchases || null })
        .then(function (r) {
          if (!r.ok) return r;
          if (r.data && r.data.ok === false) return r.data;
          var pid = r.data.program_id;
          var before = ((membership(b) || {}).program || {}).rewards || [];
          var keep = p.rewards.map(function (x) { return x.id; });
          var ops = p.rewards.map(function (x) { return { p_program_id: pid, p_reward_id: x.id || null, p_name: x.name, p_stamps_cost: x.stamps_cost, p_status: 'active' }; })
            .concat(before.filter(function (x) { return keep.indexOf(x.reward_id || x.id) === -1; }).map(function (x) { return { p_program_id: pid, p_reward_id: x.reward_id || x.id, p_name: x.name, p_stamps_cost: x.stamps_cost, p_status: 'archived' }; }));
          return ops.reduce(function (prev, a) {
            return prev.then(function (res) { if (!res.ok) return res; return rpc('loyalty_save_reward', a).then(function (x) { return x.ok && x.data && x.data.ok === false ? x.data : x; }); });
          }, Promise.resolve({ ok: true })).then(function (res) { return res.ok ? { ok: true } : { ok: false, code: res.code, partial: 'programme_saved' }; });
        });
    };
    api.joinCode = function (loc) {
      if (!ready()) return { ok: false, code: 'not_configured' };
      return api.me().then(function (me) {
        if (!me.ok) return me;
        var hit = null;
        me.businesses.forEach(function (b) { b.locations.forEach(function (l) { if (l.id === loc) hit = { join_code: l.join_code, cafe_name: l.name, business_name: b.name }; }); });
        return hit ? { ok: true, join_code: hit.join_code, cafe_name: hit.cafe_name, business_name: hit.business_name } : { ok: false, code: 'not_found' };
      });
    };
    /* The set-up checklist's ticks are kept on this device only. */
    api.onboarding = function () { try { return { ok: true, state: JSON.parse(localStorage.getItem('cupd-biz-onboarding') || 'null') || { done: {} } }; } catch (e) { return { ok: true, state: { done: {} } }; } };
    api.saveOnboarding = function (s) { localStorage.setItem('cupd-biz-onboarding', JSON.stringify(s)); return { ok: true }; };

    api.signIn = function (email, password) {
      if (!ready()) return { ok: false, code: 'not_configured' };
      return client.auth.signInWithPassword({ email: email, password: password }).then(function (r) {
        return r.error ? { ok: false, code: 'invalid_credentials' } : { ok: true, user: { id: r.data.user.id, email: r.data.user.email } };
      });
    };
    api.signOut = function () { meCache = null; return ready() ? client.auth.signOut().then(function () { return { ok: true }; }) : { ok: true }; };
    api.session = function () {
      if (!ready()) return { ok: true, user: null };
      return client.auth.getSession().then(function (r) { var u = r.data.session && r.data.session.user; return { ok: true, user: u ? { id: u.id, email: u.email } : null }; });
    };
    // Subscription, checkout and the billing portal go through Edge Functions
    // (Stripe TEST mode only) that don't exist yet: these refuse for now.
    ['subscription', 'simulateCheckout', 'setCancel', 'simulateCardFix', 'simulateApproval'].forEach(function (op) { api[op] = function () { return { ok: false, code: 'not_configured' }; }; });
    return api;
  }

  window.CupdBizSupabaseAdapter = { create: create, functions: MAP, contract: CONTRACT };
})();
