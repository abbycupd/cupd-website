/* ==========================================================================
   Cupd. Business: DEVELOPMENT FIXTURE BACKEND
   --------------------------------------------------------------------------
   A stand-in for the app repo's Supabase functions, for local development
   only. It imitates their rules (single-use and expiring codes, scan
   sessions, cooldowns, daily caps, idempotency keys, role and location
   checks, entitlements, the feature flag, Wallet passes being stamp-only)
   and returns the same shapes and { ok:false, code } refusals, so the pages
   behave the same when the real backend is connected.

   It proves nothing about real security. Only the real backend, tested
   with test accounts behind the feature flag, can do that.

   State lives in this browser's store. When the page is served by
   tests/business/dev-server.mjs, it is also shared through that server,
   so a phone and a laptop see the same fictional data.
   ========================================================================== */
(function () {
  'use strict';

  /* Demo mode: the public demo (/cafes/demo/) opens these pages with ?demo=1.
     Then everything lives in this tab's sessionStorage only: no server, no
     sync, signed in as the fictional owner, gone when the tab closes. */
  var DEMO = (function () {
    try {
      if (/[?&]demo=1(&|$)/.test(location.search)) sessionStorage.setItem('cupd-demo', '1');
      return sessionStorage.getItem('cupd-demo') === '1';
    } catch (e) { return false; }
  })();
  var store = DEMO ? sessionStorage : localStorage;
  var KEY = DEMO ? 'cupd-demo-db-v4' : 'cupd-biz-dev-db-v4';
  var SESSION_KEY = 'cupd-biz-dev-session';
  var SYNC_URL = '/__dev/fixture-db';
  var MIN = 60000;
  var Seed = window.CupdBizFixtureSeed;

  var PERMS = {
    /* owner = Owner, manager = Editor, barista = Treats staff (labels proposed
       to the app session; the codes stay as they are). Only owners manage the
       team and billing. */
    owner: ['scan', 'dashboard', 'profile', 'insights', 'customers', 'analytics', 'ledger', 'ledger.reverse.any', 'staff', 'staff.managers', 'programme', 'programme.edit', 'subscription', 'audit'],
    manager: ['scan', 'dashboard', 'profile', 'insights', 'customers', 'analytics', 'ledger', 'ledger.reverse.any', 'programme', 'programme.edit'],
    barista: ['scan', 'ledger.reverse.own'],
  };
  var LIMITS = { stampsRequired: [2, 50], rewardCost: [1, 50], perVisit: [1, 10], cooldown: [0, 240], dailyCap: [1, 50], rewards: 10, terms: 2000, eligible: 300, name: 60 };

  /* ---------------------------------------------------------------- store */
  var db = null;
  var sync = { available: null };
  var failNext = null;

  function load() {
    try { db = JSON.parse(store.getItem(KEY) || 'null'); } catch (e) { db = null; }
    if (!db || db.version !== 4) { db = Seed.build(); save(); }
    if (DEMO) {
      var as = (/[?&]as=(owner|editor|staff)(&|$)/.exec(location.search) || [])[1];
      var who = { owner: 'u-owner', editor: 'u-manager', staff: 'u-barista' }[as];
      if (who || !store.getItem(SESSION_KEY)) store.setItem(SESSION_KEY, JSON.stringify({ user_id: who || 'u-owner', expires: now() + 12 * 3600000 }));
    }
  }
  function save() {
    try { store.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage full: keep in memory */ }
  }
  function pull() {
    if (DEMO || sync.available === false) { load(); return Promise.resolve(); }   // no dev server: share between tabs through this browser's storage
    return fetch(SYNC_URL, { cache: 'no-store' }).then(function (r) {
      if (r.status === 204) { sync.available = true; return push(); }   // server has nothing yet: give it ours
      if (!r.ok) { sync.available = false; load(); return; }
      sync.available = true;
      return r.json().then(function (remote) {
        if (remote && remote.version === 4) { db = remote; save(); }
      });
    }).catch(function () { sync.available = false; load(); });
  }
  function push() {
    save();
    if (DEMO || !sync.available) return Promise.resolve();
    return fetch(SYNC_URL, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(db) }).catch(function () {});
  }

  /* -------------------------------------------------------------- helpers */
  function ok(o) { o = o || {}; o.ok = true; return o; }
  function fail(code, extra) { var o = { ok: false, code: code }; for (var k in extra || {}) o[k] = extra[k]; return o; }
  function find(arr, id) { for (var i = 0; i < arr.length; i++) if (arr[i].id === id) return arr[i]; return null; }
  function now() { return Date.now(); }
  function uid(p) { return p + '-' + Math.random().toString(36).slice(2, 10); }
  function clamp(n, r) { return typeof n === 'number' && isFinite(n) && n === Math.floor(n) && n >= r[0] && n <= r[1]; }
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
  function user(id) { return find(db.users, id); }
  function customer(id) { return find(db.customers, id); }
  function loc(id) { return find(db.locations, id); }

  function currentUserId() {
    try { var s = JSON.parse(store.getItem(SESSION_KEY) || 'null'); return s && s.expires > now() ? s.user_id : null; } catch (e) { return null; }
  }
  function approvalFlagOn(userId) {
    if (db.approvalFlag === 'on') return true;
    if (db.approvalFlag === 'allowlist') return db.testAccounts.indexOf(userId) !== -1;
    return false;
  }
  function featureOk(userId) {
    if (db.flag === 'on') return true;
    if (db.flag === 'allowlist') return db.testAccounts.indexOf(userId) !== -1;
    return false;
  }
  /* The guard every real business function starts with. */
  function guard() {
    var u = currentUserId();
    if (!u) return { error: fail('not_signed_in') };
    if (!featureOk(u)) return { error: fail('feature_unavailable') };
    return { user: u };
  }
  function membership(userId, businessId) {
    return db.members.filter(function (m) { return m.user_id === userId && m.business_id === businessId && m.status === 'active'; })[0] || null;
  }
  function can(m, perm) { return !!m && PERMS[m.role].indexOf(perm) !== -1; }
  function scopeLocations(m) {
    return db.locations.filter(function (l) { return l.business_id === m.business_id && (!m.location_id || l.id === m.location_id); });
  }
  function inScope(m, locationId) { return scopeLocations(m).some(function (l) { return l.id === locationId; }); }

  function subStatus(s) {
    if (!s) return 'none';
    if (s.status === 'canceled') return 'canceled';
    if (s.cancel_at_period_end && new Date(s.current_period_end).getTime() < now()) return 'canceled';
    return s.status;
  }
  /* business_location_entitled(location, 'loyalty'): one subscription per location */
  function entitled(locationId) { return !!loc(locationId) && subLive(db.subs[locationId]); }
  function rateHit(bucket, windowMs, max) {
    var w = Math.floor(now() / windowMs);
    var k = bucket + ':' + w;
    db.rate[k] = (db.rate[k] || 0) + 1;
    // tidy old windows
    Object.keys(db.rate).forEach(function (key) { if (+key.split(':').pop() < w - 1) delete db.rate[key]; });
    return db.rate[k] > max;
  }
  function audit(businessId, actor, action, detail) {
    db.audit.push({ id: db.nextAudit++, business_id: businessId, actor: actor, action: action, detail: detail, created_at: now() });
  }
  function rewardsJson(businessId, balance) {
    return db.rewards.filter(function (r) { return r.business_id === businessId && r.status === 'active'; })
      .sort(function (a, b) { return a.stamps_cost - b.stamps_cost; })
      .map(function (r) { return { id: r.id, name: r.name, stamps_cost: r.stamps_cost, available: balance >= r.stamps_cost }; });
  }
  function cardFor(businessId, customerId) {
    return db.cards.filter(function (c) { return c.business_id === businessId && c.customer_id === customerId; })[0] || null;
  }
  function idem(key, fn) {
    if (!key) return fail('invalid_idempotency_key');
    if (db.idempotency[key]) { var r = JSON.parse(JSON.stringify(db.idempotency[key])); r.duplicate = true; return r; }
    var res = fn();
    if (res.ok) db.idempotency[key] = res;
    return res;
  }

  /* ---------------------------------------------------- customer codes */
  /* Mirrors api-contract-v1 §2, with a DEV prefix the real backend refuses:
     App token (60 s, single use):  CUPD:DEV:L1:<hex>, issued into db.tokens
     The same token typed:          8 digits, "1234 5678" / "1234-5678"
     Wallet pass (static, stamp only): CUPD:DEV:P1:<customer>
     Practice token: same formats, valid only at its own business. */
  var CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  function hex(n) { var h = ''; for (var i = 0; i < n; i++) h += Math.floor(Math.random() * 16).toString(16); return h; }
  function issueToken(customerId, practice) {
    var t = now();
    db.tokens = (db.tokens || []).filter(function (x) { return x.expires_at > t - 15 * MIN; });
    var manual;
    do { manual = String(Math.floor(Math.random() * 1e8)).padStart(8, '0'); } while (db.tokens.some(function (x) { return x.manual === manual && x.expires_at > t; }));
    var tok = { id: uid('tok'), code: 'CUPD:DEV:L1:' + hex(32), manual: manual, customer_id: customerId, issued_at: t, expires_at: t + 60000, used: false,
      practice: practice ? practice.business_id : null };
    db.tokens.push(tok);
    return tok;
  }
  function parseCode(raw) {
    var code = String(raw || '').trim();
    var digits = code.replace(/[\s-]+/g, '');
    if (/^\d{8}$/.test(digits)) {
      var live = (db.tokens || []).filter(function (x) { return x.manual === digits && !x.used && x.expires_at > now(); });
      if (live.length > 1) return { kind: 'manual', error: 'code_ambiguous' };
      if (!live.length) return { kind: 'manual', error: 'invalid_code' };      // wrong, used or expired: same answer
      return { kind: 'manual', token: live[0] };
    }
    if (/^CUPD:DEV:L1:[0-9a-f]{32}$/i.test(code)) {
      var t = (db.tokens || []).filter(function (x) { return x.code === code; })[0];
      if (!t) return { error: 'invalid_code' };
      if (t.used) return { error: 'code_already_used' };
      if (t.expires_at < now()) return { error: 'code_expired' };
      return { kind: 'app', token: t };
    }
    var m = /^CUPD:DEV:P1:([a-z0-9-]+)$/i.exec(code);
    if (m) return { kind: 'wallet', customer_id: m[1] };
    if (/^CUPD:(L1|P1):/i.test(code)) return { error: 'invalid_code', hint: 'real_code_in_dev' };
    return { error: 'invalid_code' };
  }
  function practiceCustomer(userId) {
    var id = 'practice-' + userId, c = customer(id);
    if (!c) { var u = user(userId); c = { id: id, display_name: u.name + ' (practice)', username: 'practice', member_number: null, practice: true, created_at: now() }; db.customers.push(c); }
    return c;
  }

  /* ------------------------------------------------------------- the API */
  var api = {};

  api.signIn = function (email, password) {
    var u = db.users.filter(function (x) { return x.email.toLowerCase() === String(email || '').trim().toLowerCase(); })[0];
    if (!u || password !== ((db.passwords || {})[u.id] || db.password)) return fail('invalid_credentials');
    store.setItem(SESSION_KEY, JSON.stringify({ user_id: u.id, expires: now() + 12 * 3600000 }));
    return ok({ user: { id: u.id, email: u.email, name: u.name } });
  };
  api.signOut = function () { store.removeItem(SESSION_KEY); return ok(); };
  api.session = function () {
    var id = currentUserId(); var u = id && user(id);
    return ok({ user: u ? { id: u.id, email: u.email, name: u.name } : null });
  };

  /* get_my_businesses() */
  api.me = function () {
    var g = guard(); if (g.error) return g.error;
    var u = user(g.user);
    var list = db.members.filter(function (m) { return m.user_id === g.user && m.status === 'active'; }).map(function (m) {
      var b = find(db.businesses, m.business_id);
      var ls = scopeLocations(m);
      return {
        id: b.id, name: b.name, is_test: b.is_test, role: m.role, permissions: PERMS[m.role].slice(),
        location_scope: m.location_id,
        locations: ls.map(function (l) { return { id: l.id, name: l.name, address: l.address, entitled: entitled(l.id), treats_status: subStatus(db.subs[l.id]) }; }),
        treats_locations: ls.filter(function (l) { return entitled(l.id); }).length,
        payment_problem: ls.some(function (l) { return subStatus(db.subs[l.id]) === 'past_due'; }),
        programme_status: db.programmes[b.id] ? db.programmes[b.id].status : 'none',
      };
    });
    var invites = db.members.filter(function (m) { return m.status === 'invited' && m.invited_email === u.email; });
    return ok({ user: { id: u.id, email: u.email, name: u.name }, businesses: list, invites: invites.length });
  };

  /* loyalty_scan(code, location) */
  api.scan = function (code, locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'scan') || !inScope(m, locationId)) return fail('forbidden');
    if (!entitled(locationId)) return fail('not_entitled');
    var prog = db.programmes[l.business_id];
    if (!prog) return fail('no_active_program');
    if (prog.status !== 'active') return fail('program_inactive');
    if (rateHit('scan:' + g.user, 10 * MIN, 60)) return fail('rate_limited', { retry_after_seconds: 600 });

    var p = parseCode(code);
    if (p.kind === 'manual' && rateHit('manual:' + g.user, 10 * MIN, 20)) return fail('rate_limited', { retry_after_seconds: 600 });   // all attempts count
    if (p.error) return fail(p.error, p.hint ? { hint: p.hint } : null);
    var practice = false, c;
    if (p.token) {
      if (p.token.practice) {
        if (p.token.practice !== l.business_id) return fail('invalid_code');
        practice = true;
      }
      c = customer(p.token.customer_id);
      if (!c) return fail('invalid_code');
      if (!practice && c.id === 'practice-' + g.user) return fail('cannot_scan_own_code');
      p.token.used = true;                                   // single use, consumed atomically with the scan
    } else {
      c = customer(p.customer_id);
      if (!c || c.practice) return fail('invalid_code');
      if (rateHit('pass:' + c.id, 10 * MIN, 6)) return fail('rate_limited', { retry_after_seconds: 600 });
    }

    var card = cardFor(l.business_id, c.id), isNew = false;
    if (!card) {
      card = { id: 'card-' + (db.nextCard++), business_id: l.business_id, customer_id: c.id, practice: practice, balance: 0, lifetime_stamps: 0, lifetime_redemptions: 0, created_at: now(), last_visit: 0 };
      db.cards.push(card); isNew = true;
    }
    // cooldown and daily cap, from this card's stamps at this business
    var mine = db.ledger.filter(function (e) { return e.card_id === card.id && e.type === 'stamp' && !e.reversed; });
    var last = mine.length ? mine[mine.length - 1].created_at : 0;
    var cooldown = Math.max(0, Math.ceil((last + prog.cooldown_minutes * MIN - now()) / 1000));
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var today = mine.filter(function (e) { return e.created_at >= dayStart.getTime(); }).reduce(function (s, e) { return s + e.stamp_delta; }, 0);
    if (practice) { cooldown = 0; today = 0; }                 // practice cards: no cooldown or cap
    var allowed = cooldown > 0 ? 0 : Math.max(0, Math.min(prog.max_stamps_per_visit, prog.daily_cap - today));

    var session = { id: uid('sess'), business_id: l.business_id, location_id: locationId, card_id: card.id, customer_id: c.id, staff_user_id: g.user,
      source: p.kind === 'wallet' ? 'wallet_pass' : p.kind === 'manual' ? 'manual_code' : 'app_code', practice: practice, expires_at: now() + 2 * MIN, stamped: false, redeemed: false };
    db.sessions = db.sessions.filter(function (s) { return s.expires_at > now() - 10 * MIN; });
    db.sessions.push(session);
    return ok({
      session_id: session.id,
      session_expires_at: new Date(session.expires_at).toISOString(),
      source: session.source,
      practice: practice,
      can_redeem: session.source !== 'wallet_pass',
      redeem_via: session.source !== 'wallet_pass' ? 'direct' : (prog.wallet_approval && approvalFlagOn(g.user) ? 'approval' : 'app_code'),
      eligible_purchases: prog.eligible_purchases || null,
      customer: { id: c.id, username: c.username, display_name: c.display_name, avatar_url: null },
      card: { card_id: card.id, balance: card.balance, stamps_required: prog.stamps_required, lifetime_stamps: card.lifetime_stamps, new_card: isNew || (card.lifetime_stamps === 0 && card.lifetime_redemptions === 0) },
      stamps_allowed_now: allowed,
      cooldown_seconds_remaining: cooldown,
      daily_cap_reached: cooldown === 0 && allowed === 0,
      rewards: rewardsJson(l.business_id, card.balance),
    });
  };

  function liveSession(sessionId, userId) {
    var s = find(db.sessions, sessionId);
    if (!s || s.staff_user_id !== userId) return { error: fail('not_found') };
    if (s.expires_at < now()) return { error: fail('session_expired') };
    var m = membership(userId, s.business_id);
    if (!m || !can(m, 'scan') || !inScope(m, s.location_id)) return { error: fail('forbidden') };   // re-checked on every action
    if (!entitled(s.location_id)) return { error: fail('not_entitled') };
    return { s: s, card: find(db.cards, s.card_id) };
  }

  /* loyalty_add_stamps(session, n, idempotency_key) */
  api.addStamps = function (sessionId, count, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var x = liveSession(sessionId, g.user); if (x.error) return x.error;
      if (x.s.stamped) return fail('already_stamped');
      var prog = db.programmes[x.s.business_id];
      if (!clamp(count, [1, prog.max_stamps_per_visit])) return fail('invalid_count');
      var mine = db.ledger.filter(function (e) { return e.card_id === x.card.id && e.type === 'stamp' && !e.reversed; });
      var last = mine.length ? mine[mine.length - 1].created_at : 0;
      if (!x.s.practice && last + prog.cooldown_minutes * MIN > now()) return fail('cooldown_active', { seconds_remaining: Math.ceil((last + prog.cooldown_minutes * MIN - now()) / 1000) });
      var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
      var today = mine.filter(function (e) { return e.created_at >= dayStart.getTime(); }).reduce(function (s, e) { return s + e.stamp_delta; }, 0);
      if (!x.s.practice && today + count > prog.daily_cap) return fail('daily_cap_reached', { remaining_today: Math.max(0, prog.daily_cap - today) });
      x.card.balance += count; x.card.lifetime_stamps += count; x.card.last_visit = now();
      var e = { id: db.nextEntry++, business_id: x.s.business_id, location_id: x.s.location_id, card_id: x.card.id, customer_id: x.s.customer_id, type: 'stamp', stamp_delta: count, staff_user_id: g.user, created_at: now(), balance_after: x.card.balance, source: x.s.source, practice: !!x.s.practice };
      db.ledger.push(e);
      x.s.stamped = true;
      return ok({ duplicate: false, entry_id: e.id, stamps_added: count, balance: x.card.balance, rewards: rewardsJson(x.s.business_id, x.card.balance) });
    });
  };

  /* loyalty_redeem_reward(session, reward, idempotency_key) */
  api.redeem = function (sessionId, rewardId, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var x = liveSession(sessionId, g.user); if (x.error) return x.error;
      var prog = db.programmes[x.s.business_id];
      if (x.s.source === 'wallet_pass') return fail('needs_app_code');   // a Treats Card never redeems directly (see the approval flow)
      if (x.s.redeemed) return fail('already_redeemed');
      var r = find(db.rewards, rewardId);
      if (!r || r.business_id !== x.s.business_id || r.status !== 'active') return fail('reward_not_found');
      if (x.card.balance < r.stamps_cost) return fail('insufficient_stamps', { balance: x.card.balance, stamps_cost: r.stamps_cost });
      x.card.balance -= r.stamps_cost; x.card.lifetime_redemptions++;
      var e = { id: db.nextEntry++, business_id: x.s.business_id, location_id: x.s.location_id, card_id: x.card.id, customer_id: x.s.customer_id, type: 'redeem', stamp_delta: -r.stamps_cost, reward_name: r.name, staff_user_id: g.user, created_at: now(), balance_after: x.card.balance, practice: !!x.s.practice };
      db.ledger.push(e);
      x.s.redeemed = true;
      return ok({ duplicate: false, entry_id: e.id, reward_name: r.name, balance: x.card.balance });
    });
  };

  /* ---- §3a: redeem from the Treats Card with phone approval ----
     The scanner asks; the customer approves in the Cupd. app; the same staff
     member then completes it. Nothing changes a balance until that last call. */
  var APPROVAL_TTL = 90 * 1000, COMPLETE_WINDOW = 2 * MIN;
  function settle(a) {
    if (a.status === 'pending' && a.expires_at < now()) a.status = 'expired';
    if (a.status === 'approved' && a.answered_at + COMPLETE_WINDOW < now()) a.status = 'expired';
    return a;
  }
  /* loyalty_request_redemption_approval(session, reward, idempotency_key) */
  api.requestApproval = function (sessionId, rewardId, key) {
    var g = guard(); if (g.error) return g.error;
    if (!approvalFlagOn(g.user)) return fail('feature_unavailable');
    return idem(key, function () {
      var x = liveSession(sessionId, g.user); if (x.error) return x.error;
      if (x.s.practice) return fail('practice_use_app_code');
      if (x.s.source !== 'wallet_pass') return fail('forbidden');          // app codes redeem directly
      var prog = db.programmes[x.s.business_id];
      if (!prog.wallet_approval) return fail('needs_app_code');            // café hasn't opted in
      if (x.s.redeemed) return fail('already_redeemed');
      var r = find(db.rewards, rewardId);
      if (!r || r.business_id !== x.s.business_id || r.status !== 'active') return fail('reward_not_found');
      if (x.card.balance < r.stamps_cost) return fail('insufficient_stamps', { balance: x.card.balance, stamps_cost: r.stamps_cost });
      var mine = db.approvals.filter(function (a) { return a.card_id === x.card.id; }).map(settle);
      if (mine.some(function (a) { return a.status === 'pending' || a.status === 'approved'; })) return fail('approval_pending');
      if (mine.filter(function (a) { return a.status === 'declined' && a.answered_at > now() - 24 * 60 * MIN; }).length >= 3) return fail('approval_paused');
      if (rateHit('approval-card:' + x.card.id, 60 * MIN, 5)) return fail('rate_limited', { retry_after_seconds: 3600 });
      if (rateHit('approval-staff:' + g.user, 10 * MIN, 30)) return fail('rate_limited', { retry_after_seconds: 600 });
      var a = { id: uid('req'), business_id: x.s.business_id, location_id: x.s.location_id, card_id: x.card.id, customer_id: x.s.customer_id,
        session_id: x.s.id, reward_id: r.id, reward_name: r.name, staff_user_id: g.user, status: 'pending', created_at: now(),
        expires_at: now() + APPROVAL_TTL, answered_at: null, entry_id: null };
      db.approvals.push(a);
      return ok({ duplicate: false, request_id: a.id, status: 'pending', expires_at: new Date(a.expires_at).toISOString() });
    });
  };
  /* loyalty_redemption_request_status(request) */
  api.approvalStatus = function (requestId) {
    var g = guard(); if (g.error) return g.error;
    var a = find(db.approvals, requestId);
    if (!a || a.staff_user_id !== g.user) return fail('forbidden');        // only the requesting staff member
    settle(a);
    return ok({ status: a.status, expires_at: new Date(a.expires_at).toISOString(), reward_name: a.reward_name, ledger_entry_id: a.entry_id });
  };
  /* loyalty_complete_approved_redemption(request, idempotency_key) */
  api.completeApproval = function (requestId, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var a = find(db.approvals, requestId);
      if (!a || a.staff_user_id !== g.user) return fail('forbidden');
      var m = membership(g.user, a.business_id);
      if (!m || !can(m, 'scan') || !inScope(m, a.location_id)) return fail('forbidden');
      if (!entitled(a.location_id)) return fail('not_entitled');
      settle(a);
      if (a.status === 'pending') return fail('approval_pending');
      if (a.status === 'declined') return fail('approval_declined');
      if (a.status === 'completed') return fail('already_redeemed');
      if (a.status !== 'approved') return fail('request_expired');
      var r = find(db.rewards, a.reward_id);
      if (!r || r.status !== 'active') return fail('reward_not_found');
      var card = find(db.cards, a.card_id);
      if (card.balance < r.stamps_cost) return fail('insufficient_stamps', { balance: card.balance, stamps_cost: r.stamps_cost });
      card.balance -= r.stamps_cost; card.lifetime_redemptions++;
      var e = { id: db.nextEntry++, business_id: a.business_id, location_id: a.location_id, card_id: card.id, customer_id: a.customer_id, type: 'redeem',
        stamp_delta: -r.stamps_cost, reward_name: r.name, staff_user_id: g.user, created_at: now(), balance_after: card.balance, source: 'wallet_pass', via: 'approval', practice: false };
      db.ledger.push(e);
      a.status = 'completed'; a.entry_id = e.id;
      var s = find(db.sessions, a.session_id); if (s) s.redeemed = true;
      return ok({ duplicate: false, entry_id: e.id, reward_name: r.name, balance: card.balance });
    });
  };
  /* loyalty_set_wallet_approval(business, enabled): business-wide owners and managers */
  api.setWalletApproval = function (businessId, enabled) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'programme.edit') || m.location_id) return fail('forbidden');
    if (!approvalFlagOn(g.user)) return fail('feature_unavailable');
    var prog = db.programmes[businessId]; if (!prog) return fail('no_active_program');
    prog.wallet_approval = !!enabled;
    audit(businessId, g.user, 'wallet_approval.' + (enabled ? 'enabled' : 'disabled'), enabled ? 'Customers can redeem from their Treats Card by approving on their phone.' : 'Phone approval switched off. Customers redeem with the code in Cupd.');
    return ok({ wallet_approval_enabled: prog.wallet_approval });
  };
  /* business_redemption_reports(business, status): owners and managers */
  api.redemptionReports = function (businessId, status) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'ledger.reverse.any')) return fail('forbidden');
    var scope = scopeLocations(m).map(function (l) { return l.id; });
    status = status || 'open';
    return ok({ reports: db.reports.filter(function (x) { return x.business_id === businessId && scope.indexOf(x.location_id) !== -1 && (status === 'all' || x.status === status); })
      .sort(function (a, b) { return b.reported_at - a.reported_at; }).map(function (x) {
        var e = find(db.ledger, x.entry_id), c = customer(x.customer_id), st = user(e.staff_user_id);
        return { report_id: x.id, entry_id: x.entry_id, note: x.note, status: x.status, reported_at: new Date(x.reported_at).toISOString(), reward_name: e.reward_name,
          redeemed_at: new Date(e.created_at).toISOString(), location_id: e.location_id, location_name: loc(e.location_id).name, staff_username: st ? st.username : null,
          customer: { display_name: c.display_name, username: c.username }, reversed: !!e.reversed };
      }) });
  };

  /* loyalty_reverse_entry(entry, reason, idempotency_key) */
  api.reverse = function (entryId, reason, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var e = find(db.ledger, entryId); if (!e) return fail('not_found');
      var m = membership(g.user, e.business_id);
      if (!m || !inScope(m, e.location_id)) return fail('forbidden');
      var why = String(reason || '').trim(); if (why.length < 3 || why.length > 200) return fail('reason_required');
      if (e.type === 'reversal') return fail('not_reversible');
      if (e.reversed) return fail('already_reversed');
      if (can(m, 'ledger.reverse.any')) { if (now() - e.created_at > 30 * 24 * 60 * MIN) return fail('too_old'); }
      else if (can(m, 'ledger.reverse.own')) { if (e.staff_user_id !== g.user) return fail('forbidden'); if (now() - e.created_at > 15 * MIN) return fail('too_old'); }
      else return fail('forbidden');
      var card = find(db.cards, e.card_id);
      if (card.balance - e.stamp_delta < 0) return fail('insufficient_stamps');
      card.balance -= e.stamp_delta;
      if (e.type === 'stamp') card.lifetime_stamps -= e.stamp_delta; else card.lifetime_redemptions--;
      var r = { id: db.nextEntry++, business_id: e.business_id, location_id: e.location_id, card_id: e.card_id, customer_id: e.customer_id, type: 'reversal', stamp_delta: -e.stamp_delta, reverses_entry_id: e.id, reason: why, staff_user_id: g.user, created_at: now(), balance_after: card.balance, practice: !!e.practice };
      db.ledger.push(r);
      e.reversed = true;
      audit(e.business_id, g.user, 'ledger.reversed', 'Reversed entry #' + e.id + ': ' + r.reason);
      return ok({ duplicate: false, entry_id: r.id, balance: card.balance });
    });
  };

  /* business_ledger(...) */
  api.ledger = function (businessId, f) {
    var g = guard(); if (g.error) return g.error;
    f = f || {};
    var m = membership(g.user, businessId);
    if (!m) return fail('forbidden');
    var barista = !can(m, 'ledger');
    var scope = scopeLocations(m).map(function (l) { return l.id; });
    var rows = db.ledger.filter(function (e) {
      if (e.business_id !== businessId || scope.indexOf(e.location_id) === -1) return false;
      if (e.practice && !f.include_practice) return false;
      if (barista && (e.staff_user_id !== g.user || e.created_at < now() - 12 * 60 * MIN)) return false;
      if (f.location_id && e.location_id !== f.location_id) return false;
      if (f.types && f.types.length && f.types.indexOf(e.type) === -1) return false;
      if (f.staff_user_id && e.staff_user_id !== f.staff_user_id) return false;
      if (f.from && e.created_at < f.from) return false;
      if (f.to && e.created_at > f.to) return false;
      if (f.search) {
        var c = customer(e.customer_id); var q = f.search.toLowerCase();
        if (!(c.display_name.toLowerCase().indexOf(q) !== -1 || c.username.indexOf(q) !== -1 || String(e.id) === q)) return false;
      }
      return true;
    }).sort(function (a, b) { return b.created_at - a.created_at || b.id - a.id; });
    var start = f.cursor || 0, limit = Math.min(f.limit || 50, 100);
    var page = rows.slice(start, start + limit).map(function (e) {
      var c = customer(e.customer_id), s = user(e.staff_user_id), l = loc(e.location_id);
      return { id: e.id, type: e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name || null, reverses_entry_id: e.reverses_entry_id || null, reason: e.reason || null,
        created_at: new Date(e.created_at).toISOString(), balance_after: e.balance_after, reversed: !!e.reversed, source: e.source || null, via: e.via || null, practice: !!e.practice,
        customer: { display_name: c.display_name, username: c.username }, card_id: e.card_id,
        staff: s ? { id: s.id, name: s.name } : null, location: { id: l.id, name: l.name } };
    });
    return ok({ entries: page, total: rows.length, next_cursor: start + limit < rows.length ? start + limit : null });
  };

  api.auditEntries = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'audit')) return fail('forbidden');
    return ok({ entries: db.audit.filter(function (a) { return a.business_id === businessId; }).sort(function (a, b) { return b.created_at - a.created_at; }).slice(0, 100).map(function (a) {
      var u = user(a.actor); return { id: a.id, action: a.action, detail: a.detail, actor: u ? u.name : 'Cupd.', created_at: new Date(a.created_at).toISOString() };
    }) });
  };

  /* business_loyalty_stats(business, location, from, to) + additive keys */
  api.stats = function (businessId, f) {
    var g = guard(); if (g.error) return g.error;
    f = f || {};
    var m = membership(g.user, businessId);
    if (!can(m, 'analytics')) return fail('forbidden');
    var scope = scopeLocations(m).map(function (l) { return l.id; });
    if (f.location_id && scope.indexOf(f.location_id) === -1) return fail('forbidden');
    var to = f.to || now(), from = f.from || to - 28 * 24 * 60 * MIN;
    var inLoc = function (e) { return f.location_id ? e.location_id === f.location_id : scope.indexOf(e.location_id) !== -1; };
    var all = db.ledger.filter(function (e) { return e.business_id === businessId && !e.practice && inLoc(e); });
    var range = all.filter(function (e) { return e.created_at >= from && e.created_at <= to; });

    var days = {}, hours = new Array(24).fill(0), perLoc = {}, perStaff = {};
    var dayKey = function (t) { var d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    for (var t = from; t <= to + 1; t += 24 * 60 * MIN) days[dayKey(t)] = { date: dayKey(t), stamps: 0, visits: 0, redemptions: 0, new_members: 0 };
    var totals = { stamps: 0, stamp_visits: 0, redemptions: 0, reversals: 0 };
    var visitDays = {};
    range.forEach(function (e) {
      var d = days[dayKey(e.created_at)];
      var L = perLoc[e.location_id] = perLoc[e.location_id] || { location_id: e.location_id, name: loc(e.location_id).name, stamps: 0, visits: 0, redemptions: 0, customers: {} };
      var S = perStaff[e.staff_user_id] = perStaff[e.staff_user_id] || { staff: (user(e.staff_user_id) || {}).name || '—', stamps: 0, redemptions: 0, reversals: 0 };
      if (e.type === 'stamp' && !e.reversed) {
        totals.stamps += e.stamp_delta; totals.stamp_visits++; L.stamps += e.stamp_delta; L.visits++; S.stamps += e.stamp_delta;
        if (d) { d.stamps += e.stamp_delta; d.visits++; }
        hours[new Date(e.created_at).getHours()]++;
        L.customers[e.customer_id] = 1;
        (visitDays[e.customer_id] = visitDays[e.customer_id] || {})[dayKey(e.created_at)] = 1;
      } else if (e.type === 'redeem' && !e.reversed) {
        totals.redemptions++; L.redemptions++; S.redemptions++; if (d) d.redemptions++;
      } else if (e.type === 'reversal') { totals.reversals++; S.reversals++; }
    });
    // members: cards whose first entry (in scope) falls before `to`
    var firstSeen = {};
    all.forEach(function (e) { if (!firstSeen[e.customer_id] || e.created_at < firstSeen[e.customer_id]) firstSeen[e.customer_id] = e.created_at; });
    var membersTotal = 0, newMembers = 0;
    Object.keys(firstSeen).forEach(function (cid) {
      var t0 = firstSeen[cid];
      if (t0 <= to) membersTotal++;
      if (t0 >= from && t0 <= to) { newMembers++; var d = days[dayKey(t0)]; if (d) d.new_members++; }
    });
    var unique = Object.keys(visitDays).length;
    var returning = Object.keys(visitDays).filter(function (cid) { return Object.keys(visitDays[cid]).length >= 2; }).length;
    var minCost = Math.min.apply(null, db.rewards.filter(function (r) { return r.business_id === businessId && r.status === 'active'; }).map(function (r) { return r.stamps_cost; }).concat([999]));
    var scopedCustomers = {};
    all.forEach(function (e) { scopedCustomers[e.customer_id] = 1; });
    var outstanding = db.cards.filter(function (c) { return c.business_id === businessId && !c.practice && scopedCustomers[c.customer_id] && c.balance >= minCost; }).length;
    var conversion = totals.redemptions + outstanding ? Math.round(100 * totals.redemptions / (totals.redemptions + outstanding)) : null;
    var dailyRows = Object.keys(days).sort().map(function (k) { return days[k]; });

    return ok({
      from: new Date(from).toISOString(), to: new Date(to).toISOString(),
      totals: { stamps_issued: totals.stamps, stamp_visits: totals.stamp_visits, redemptions: totals.redemptions, reversals: totals.reversals,
        unique_customers: unique, returning_customers: returning, new_members: newMembers, members_total: membersTotal,
        outstanding_rewards: outstanding, reward_conversion_pct: conversion },
      daily: dailyRows,
      by_hour: hours,
      per_location: Object.keys(perLoc).map(function (k) { var L = perLoc[k]; return { location_id: L.location_id, name: L.name, stamps: L.stamps, visits: L.visits, redemptions: L.redemptions, customers: Object.keys(L.customers).length }; }),
      per_staff: m.role === 'owner' ? Object.keys(perStaff).map(function (k) { return perStaff[k]; }) : null,
    });
  };

  /* business_loyalty_members(...) */
  api.customers = function (businessId, f) {
    var g = guard(); if (g.error) return g.error;
    f = f || {};
    var m = membership(g.user, businessId);
    if (!can(m, 'customers')) return fail('forbidden');
    var scope = scopeLocations(m).map(function (l) { return l.id; });
    var minCost = Math.min.apply(null, db.rewards.filter(function (r) { return r.business_id === businessId && r.status === 'active'; }).map(function (r) { return r.stamps_cost; }).concat([999]));
    var seenAt = {}, visits = {};
    db.ledger.forEach(function (e) {
      if (e.business_id !== businessId || e.practice || scope.indexOf(e.location_id) === -1) return;
      if (f.location_id && e.location_id !== f.location_id) return;
      seenAt[e.card_id] = Math.max(seenAt[e.card_id] || 0, e.created_at);
      if (e.type === 'stamp' && !e.reversed) visits[e.card_id] = (visits[e.card_id] || 0) + 1;
    });
    var rows = db.cards.filter(function (c) { return c.business_id === businessId && !c.practice && seenAt[c.id]; }).map(function (c) {
      var cu = customer(c.customer_id);
      return { card_id: c.id, display_name: cu.display_name, username: cu.username, balance: c.balance, visits: visits[c.id] || 0,
        last_visit: new Date(seenAt[c.id]).toISOString(), joined: new Date(c.created_at).toISOString(), reward_ready: c.balance >= minCost, _last: seenAt[c.id], _joined: c.created_at };
    });
    var q = (f.search || '').trim().toLowerCase();
    if (q) rows = rows.filter(function (r) { return r.display_name.toLowerCase().indexOf(q) !== -1 || r.username.indexOf(q) !== -1; });
    if (f.filter === 'reward_ready') rows = rows.filter(function (r) { return r.reward_ready; });
    if (f.filter && ['all', 'reward_ready', 'new', 'lapsed'].indexOf(f.filter) === -1) return fail('invalid_filter');
    if (q.length > 60) return fail('invalid_search');
    if (f.filter === 'new') rows = rows.filter(function (r) { return r._joined > now() - 30 * 24 * 60 * MIN; });
    if (f.filter === 'lapsed') rows = rows.filter(function (r) { return r._last < now() - 30 * 24 * 60 * MIN; });
    rows.sort(function (a, b) { return b._last - a._last; });
    var start = f.cursor || 0, limit = Math.min(f.limit || 25, 100);
    return ok({ customers: rows.slice(start, start + limit).map(function (r) { delete r._last; delete r._joined; return r; }), total: rows.length,
      next_cursor: start + limit < rows.length ? start + limit : null });
  };

  /* business_member_history(business, card) */
  api.customerHistory = function (businessId, cardId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'customers')) return fail('forbidden');
    var card = find(db.cards, cardId);
    if (!card || card.business_id !== businessId) return fail('not_found');   // never another café's card
    var cu = customer(card.customer_id);
    return ok({ customer: { display_name: cu.display_name, username: cu.username }, card: { balance: card.balance, lifetime_stamps: card.lifetime_stamps, lifetime_redemptions: card.lifetime_redemptions, joined: new Date(card.created_at).toISOString() },
      rewards: rewardsJson(businessId, card.balance),
      entries: db.ledger.filter(function (e) { return e.card_id === cardId; }).sort(function (a, b) { return b.created_at - a.created_at; }).slice(0, 50).map(function (e) {
        return { id: e.id, type: e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name || null, reversed: !!e.reversed, created_at: new Date(e.created_at).toISOString(), location: loc(e.location_id).name, staff: (user(e.staff_user_id) || {}).name || '—' };
      }) });
  };

  api.recentActivity = function (businessId, limit) {
    var r = api.ledger(businessId, { limit: limit || 8 });
    return r.ok ? ok({ entries: r.entries }) : r;
  };

  /* programme: loyalty_save_program / loyalty_save_reward / brand */
  api.programme = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'programme')) return fail('forbidden');
    return ok({ programme: JSON.parse(JSON.stringify(db.programmes[businessId] || null)),
      rewards: db.rewards.filter(function (r) { return r.business_id === businessId && r.status === 'active'; }).sort(function (a, b) { return a.stamps_cost - b.stamps_cost; }),
      brand: JSON.parse(JSON.stringify(db.brand[businessId] || {})),
      locations: db.locations.filter(function (l) { return l.business_id === businessId; }).map(function (l) { return { id: l.id, name: l.name, entitled: entitled(l.id) }; }),
      can_edit: can(m, 'programme.edit') && !m.location_id });
  };
  api.saveProgramme = function (businessId, p) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'programme.edit') || m.location_id) return fail('forbidden');
    var name = String(p.name || '').trim();
    if (!name || name.length > LIMITS.name) return fail('invalid_name');
    if (!clamp(p.stamps_required, LIMITS.stampsRequired)) return fail('invalid_stamps_required');
    if (!clamp(p.max_stamps_per_visit, LIMITS.perVisit)) return fail('invalid_max_stamps_per_visit');
    if (!clamp(p.cooldown_minutes, LIMITS.cooldown)) return fail('invalid_cooldown');
    if (!clamp(p.daily_cap, LIMITS.dailyCap)) return fail('invalid_daily_cap');
    if (['active', 'paused'].indexOf(p.status) === -1) return fail('invalid_status');
    if ((p.terms || '').length > LIMITS.terms) return fail('terms_too_long');
    if ((p.eligible_purchases || '').length > LIMITS.eligible) return fail('eligible_purchases_too_long');
    var rewards = p.rewards || [];
    if (!rewards.length) return fail('reward_required');
    if (rewards.length > LIMITS.rewards) return fail('too_many_rewards');
    for (var i = 0; i < rewards.length; i++) {
      if (!String(rewards[i].name || '').trim()) return fail('invalid_reward_name', { index: i });
      if (!clamp(rewards[i].stamps_cost, LIMITS.rewardCost)) return fail('invalid_stamps_cost', { index: i });
    }
    var prev = db.programmes[businessId] || { id: uid('p') };
    db.programmes[businessId] = { id: prev.id, name: name, stamps_required: p.stamps_required, max_stamps_per_visit: p.max_stamps_per_visit, cooldown_minutes: p.cooldown_minutes,
      daily_cap: p.daily_cap, status: p.status, eligible_purchases: (p.eligible_purchases || '').trim(), terms: (p.terms || '').trim(), wallet_approval: !!prev.wallet_approval, updated_at: now() };
    // rewards: archive those not kept, update or add the rest (balances never change)
    var keep = {};
    rewards.forEach(function (r) {
      var ex = r.id && find(db.rewards, r.id);
      if (ex && ex.business_id === businessId) { ex.name = String(r.name).trim(); ex.stamps_cost = r.stamps_cost; ex.status = 'active'; keep[ex.id] = 1; }
      else { var nr = { id: uid('r'), business_id: businessId, name: String(r.name).trim(), stamps_cost: r.stamps_cost, status: 'active' }; db.rewards.push(nr); keep[nr.id] = 1; }
    });
    db.rewards.forEach(function (r) { if (r.business_id === businessId && !keep[r.id]) r.status = 'archived'; });
    audit(businessId, g.user, 'programme.saved', name + ': ' + p.stamps_required + ' stamps, ' + rewards.length + (rewards.length === 1 ? ' reward' : ' rewards') + ', ' + p.status + '.');
    return ok();
  };
  api.saveBrand = function (businessId, b) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'programme.edit') || m.location_id) return fail('forbidden');
    var hx = /^#[0-9A-Fa-f]{6}$/;
    if (!hx.test(b.bg) || !hx.test(b.fg) || !hx.test(b.label)) return fail('invalid_colour');
    if (b.logo && (b.logo.length > 280000 || !/^data:image\/(png|jpeg|webp);base64,/.test(b.logo))) return fail('invalid_logo');
    db.brand[businessId] = { display_name: String(b.display_name || '').trim().slice(0, 40) || find(db.businesses, businessId).name, logo: b.logo || null, bg: b.bg, fg: b.fg, label: b.label };
    audit(businessId, g.user, 'brand.saved', 'Updated logo and colours.');
    return ok();
  };

  /* staff: business_list_members / invite / update / revoke */
  api.staff = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'staff')) return fail('forbidden');
    return ok({ me: m.id, my_role: m.role, members: db.members.filter(function (x) { return x.business_id === businessId && x.status !== 'revoked'; }).map(function (x) {
      var u = x.user_id && user(x.user_id);
      return { id: x.id, name: u ? u.name : null, email: u ? u.email : x.invited_email, role: x.role, location_id: x.location_id, location: x.location_id ? loc(x.location_id).name : 'all locations', status: x.status, since: new Date(x.created_at).toISOString() };
    }), locations: db.locations.filter(function (l) { return l.business_id === businessId; }).map(function (l) { return { id: l.id, name: l.name }; }) });
  };
  function manageCheck(m, targetRole) {
    if (!can(m, 'staff')) return 'forbidden';
    if (targetRole === 'owner') return 'invalid_role';
    if (targetRole === 'manager' && !can(m, 'staff.managers')) return 'forbidden';
    return null;
  }
  api.invite = function (businessId, email, role, locationId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    var err = manageCheck(m, role); if (err) return fail(err);
    if (['manager', 'barista'].indexOf(role) === -1) return fail('invalid_role');
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('invalid_email');
    if (user(g.user).email === email) return fail('cannot_invite_self');
    var existing = db.members.filter(function (x) { if (x.business_id !== businessId || x.status === 'revoked') return false; var u = x.user_id && user(x.user_id); return (u ? u.email : x.invited_email) === email; })[0];
    if (existing) return fail('already_member');
    if (locationId && (!loc(locationId) || loc(locationId).business_id !== businessId)) return fail('not_found');
    if (m.location_id && locationId !== m.location_id) return fail('forbidden');
    if (rateHit('invite:' + g.user, 60 * MIN, 20)) return fail('rate_limited');
    db.members.push({ id: uid('m'), business_id: businessId, user_id: null, invited_email: email, role: role, location_id: locationId || null, status: 'invited', created_at: now() });
    audit(businessId, g.user, 'staff.invited', 'Invited ' + email + ' as ' + role + (locationId ? ' at ' + loc(locationId).name : '') + '.');
    return ok();
  };
  api.updateMember = function (businessId, memberId, role, locationId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    var t = find(db.members, memberId);
    if (!t || t.business_id !== businessId) return fail('not_found');
    if (t.id === m.id) return fail('forbidden');                // can't change your own role
    if (t.role === 'owner') return fail('forbidden');
    var err = manageCheck(m, role) || manageCheck(m, t.role); if (err) return fail(err);
    t.role = role; t.location_id = locationId || null;
    audit(businessId, g.user, 'staff.updated', ((t.user_id && user(t.user_id).name) || t.invited_email) + ' is now ' + role + (locationId ? ' at ' + loc(locationId).name : ' at all locations') + '.');
    return ok();
  };
  api.revokeMember = function (businessId, memberId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    var t = find(db.members, memberId);
    if (!t || t.business_id !== businessId) return fail('not_found');
    if (t.role === 'owner' || t.id === m.id) return fail('forbidden');
    var err = manageCheck(m, t.role); if (err) return fail(err);
    t.status = 'revoked';
    audit(businessId, g.user, 'staff.revoked', 'Removed ' + ((t.user_id && user(t.user_id).name) || t.invited_email) + '.');
    return ok();
  };

  /* ==================================================================
     BILLING: one Cupd. Treats subscription per café location.
     Mirrors the proposed server flow (docs/cafes/STRIPE.md):
       createCheckout   owner only, server-side price, refuses a location
                        that already has a live subscription, reuses an
                        open session instead of making a second one
       payCheckout      stands in for Stripe Checkout (test cards only)
       settleCheckouts  stands in for the verified webhook, which arrives
                        a few seconds after payment. Nothing unlocks from
                        the success page alone.
     ================================================================== */
  var LIVE_SUB = ['active', 'trialing', 'past_due'];
  function planCfg(code) { return ((window.CUPD_BUSINESS || {}).pricing || {}).plans[code] || null; }
  function treatsPrice() { var p = planCfg('treats'); return p ? p.amount : 1999; }
  function locSub(locationId) { return db.subs[locationId] || null; }
  function subLive(s) { return LIVE_SUB.indexOf(subStatus(s)) !== -1; }
  function copy(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function iso(ms) { return new Date(ms).toISOString(); }

  function settleCheckouts() {
    db.checkouts.forEach(function (c) {
      if (c.status === 'open' && c.expires_at < now()) c.status = 'expired';
      if (c.status === 'complete' && !c.applied && c.webhook_at <= now()) {
        var l = loc(c.location_id);
        db.subs[c.location_id] = { plan_code: 'treats', status: 'active', current_period_end: iso(now() + 30 * 24 * 60 * MIN), cancel_at_period_end: false,
          provider: 'stripe', mode: 'test', subscription_ref: 'sub_test_' + hex(14), started_at: iso(now()) };
        (db.invoices[l.business_id] = db.invoices[l.business_id] || []).unshift({ number: 'TEST-' + String(fnv(c.id) % 100000).padStart(5, '0'), date: iso(now()), location: l.name, amount: treatsPrice(), status: 'paid' });
        db.paymentMethods[l.business_id] = db.paymentMethods[l.business_id] || 'Visa ending 4242 (test)';
        c.applied = true;
        audit(l.business_id, c.user_id, 'billing.subscription_started', 'Treats started for ' + l.name + ' after a verified payment (simulated webhook).');
      }
    });
  }
  function locBilling(l) {
    var s = locSub(l.id);
    var open = db.checkouts.filter(function (c) { return c.location_id === l.id && (c.status === 'open' || (c.status === 'complete' && !c.applied)); })[0];
    return { id: l.id, name: l.name, address: l.address, entitled: entitled(l.id), status: subStatus(s), subscription: copy(s),
      checkout: open ? { id: open.id, status: open.status === 'complete' ? 'confirming' : 'open' } : null };
  }

  api.billing = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'subscription')) return fail('forbidden');
    settleCheckouts();
    return ok({ price_minor: treatsPrice(), currency: 'GBP', checkout_enabled: true, mode: 'test',
      locations: db.locations.filter(function (l) { return l.business_id === businessId; }).map(locBilling),
      invoices: (db.invoices[businessId] || []).slice(), payment_method: db.paymentMethods[businessId] || null });
  };
  api.createCheckout = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!can(m, 'subscription')) return fail('forbidden');
    settleCheckouts();
    if (subLive(locSub(locationId))) return fail('already_subscribed');
    var open = db.checkouts.filter(function (c) { return c.location_id === locationId && c.status === 'open'; })[0];
    if (!open) {
      var pending = db.checkouts.filter(function (c) { return c.location_id === locationId && c.status === 'complete' && !c.applied; })[0];
      if (pending) return fail('checkout_confirming');
      if (rateHit('checkout:' + g.user, 60 * MIN, 10)) return fail('rate_limited');
      open = { id: 'cs_test_' + hex(24), business_id: l.business_id, location_id: locationId, user_id: g.user, status: 'open', created_at: now(), expires_at: now() + 30 * MIN };
      db.checkouts.push(open);
    }
    return ok({ session_id: open.id, url: '/business/app/billing/checkout/?session=' + open.id });
  };
  api.checkoutSession = function (sessionId) {
    var g = guard(); if (g.error) return g.error;
    settleCheckouts();
    var c = find(db.checkouts, sessionId);
    if (!c || c.user_id !== g.user) return fail('not_found');
    var l = loc(c.location_id);
    return ok({ id: c.id, status: c.status, location_name: l.name, address: l.address, business_name: find(db.businesses, l.business_id).name,
      amount: treatsPrice(), email: user(g.user).email, expires_at: iso(c.expires_at) });
  };
  /* Stripe's test cards: 4242… pays, 4000 0000 0000 0002 is declined, …9995 has insufficient funds. */
  api.payCheckout = function (sessionId, card) {
    var g = guard(); if (g.error) return g.error;
    settleCheckouts();
    var c = find(db.checkouts, sessionId);
    if (!c || c.user_id !== g.user) return fail('not_found');
    if (c.status !== 'open') return fail('session_closed');
    var digits = String(card || '').replace(/\D/g, '');
    if (digits === '4000000000000002') return fail('card_declined');
    if (digits === '4000000000009995') return fail('insufficient_funds');
    if (digits !== '4242424242424242') return fail('test_card_only');
    c.status = 'complete'; c.webhook_at = now() + 3500;
    return ok({ redirect: '/business/app/billing/?checkout=success&session_id=' + c.id });
  };
  api.checkoutStatus = function (sessionId) {
    var g = guard(); if (g.error) return g.error;
    settleCheckouts();
    var c = find(db.checkouts, sessionId);
    if (!c || c.user_id !== g.user) return fail('not_found');
    return ok({ status: c.applied ? 'active' : c.status === 'complete' ? 'confirming' : c.status, location_id: c.location_id, location_name: loc(c.location_id).name });
  };
  /* What Stripe's Customer Portal does, simulated: cancel at period end, resume, update the card. */
  api.setCancel = function (locationId, cancel) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    if (!can(membership(g.user, l.business_id), 'subscription')) return fail('forbidden');
    var s = locSub(locationId); if (!s || !subLive(s)) return fail('not_found');
    s.cancel_at_period_end = !!cancel;
    audit(l.business_id, g.user, 'billing.subscription', (cancel ? 'Treats set to end on ' : 'Treats kept beyond ') + new Date(s.current_period_end).toLocaleDateString('en-GB') + ' for ' + l.name + ' (simulated portal).');
    return ok();
  };
  /* With the real backend this returns a Stripe Customer Portal URL; here the billing page shows a simulated portal. */
  api.openPortal = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    if (!can(membership(g.user, businessId), 'subscription')) return fail('forbidden');
    return ok({ simulated: true });
  };
  api.updateCard = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    if (!can(membership(g.user, businessId), 'subscription')) return fail('forbidden');
    db.paymentMethods[businessId] = 'Mastercard ending 4444 (test)';
    db.locations.filter(function (l) { return l.business_id === businessId; }).forEach(function (l) {
      var s = locSub(l.id); if (s && s.status === 'past_due') { s.status = 'active'; s.current_period_end = iso(now() + 30 * 24 * 60 * MIN); }
    });
    (db.invoices[businessId] || []).forEach(function (i) { if (i.status === 'open') i.status = 'paid'; });
    return ok();
  };

  /* ==================================================================
     CAFÉ PROFILES (free). Edits save as a private draft; "publish"
     makes them public. New photos are checked before they appear.
     ================================================================== */
  var FEATURES = ['Oat milk at no extra cost', 'Decaf available', 'Dog friendly', 'Step-free access', 'Wi-Fi', 'Outdoor seating', 'Card only', 'Takeaway cups welcome'];
  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  function profileOf(l) {
    if (!db.profiles[l.id]) db.profiles[l.id] = Seed.blankProfile(l);
    return db.profiles[l.id];
  }
  function canProfile(g, l) { var m = membership(g.user, l.business_id); return !!m && can(m, 'profile') && inScope(m, l.id); }
  function cleanProfile(d) {
    var s = function (v, n) { return String(v == null ? '' : v).replace(/\s+$/g, '').slice(0, n); };
    var errs = [];
    if (String(d.tagline || '').length > 80) errs.push('tagline_too_long');
    if (String(d.story || '').length > 1500) errs.push('story_too_long');
    var menu = (Array.isArray(d.menu) ? d.menu : []).slice(0, 12).map(function (sec) {
      return { section: s(sec.section, 40) || 'Menu', items: (Array.isArray(sec.items) ? sec.items : []).slice(0, 40).map(function (it) {
        var p = it.price_minor === '' || it.price_minor == null ? null : Math.round(Number(it.price_minor));
        if (p != null && !(p >= 0 && p <= 100000)) errs.push('invalid_price');
        return { name: s(it.name, 60), price_minor: p, note: s(it.note, 120), tags: (it.tags || []).filter(function (t) { return ['v', 'vg', 'gf'].indexOf(t) !== -1; }) };
      }).filter(function (it) { return it.name; }) };
    });
    var hours = {};
    DAYS.forEach(function (k) {
      hours[k] = ((d.hours || {})[k] || []).slice(0, 3).filter(function (r) {
        var okR = /^([01]\d|2[0-3]):[0-5]\d$/.test(r[0]) && /^([01]\d|2[0-3]):[0-5]\d$/.test(r[1]) && r[0] < r[1];
        if (!okR) errs.push('invalid_hours');
        return okR;
      });
    });
    var L = d.links || {}, links = {};
    if (L.website) { if (!/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(L.website)) errs.push('invalid_website'); else links.website = s(L.website, 200); }
    if (L.instagram) { var ig = String(L.instagram).replace(/^@/, ''); if (!/^[A-Za-z0-9._]{1,30}$/.test(ig)) errs.push('invalid_instagram'); else links.instagram = ig; }
    if (L.tiktok) { var tt = String(L.tiktok).replace(/^@/, ''); if (!/^[A-Za-z0-9._]{2,24}$/.test(tt)) errs.push('invalid_tiktok'); else links.tiktok = tt; }
    if (L.phone) { if (!/^\+?[0-9 ()-]{6,20}$/.test(L.phone)) errs.push('invalid_phone'); else links.phone = s(L.phone, 20); }
    if (L.email) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(L.email)) errs.push('invalid_email'); else links.email = s(L.email, 120); }
    return { errors: errs, value: {
      tagline: s(d.tagline, 80), story: s(d.story, 1500), cover: d.cover || null,
      photos: (Array.isArray(d.photos) ? d.photos : []).slice(0, 12), menu: menu, hours: hours, hours_note: s(d.hours_note, 120), hours_confirmed: !!d.hours_confirmed, links: links,
      features: (d.features || []).filter(function (f) { return FEATURES.indexOf(f) !== -1; }),
    } };
  }
  function profileOut(l, p) {
    return ok({ location: { id: l.id, name: l.name, address: l.address }, business_name: find(db.businesses, l.business_id).name,
      published: copy(p.published), draft: copy(p.draft), pending_photos: p.pending_photos.slice(), saved_at: p.saved_at ? iso(p.saved_at) : null,
      published_at: p.published_at ? iso(p.published_at) : null, preview_seen: !!p.preview_seen, stats: copy(p.stats), features: FEATURES.slice() });
  }
  api.profile = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    if (!canProfile(g, l)) return fail('forbidden');
    return profileOut(l, profileOf(l));
  };
  api.saveProfile = function (locationId, draft) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    if (!canProfile(g, l)) return fail('forbidden');
    var c = cleanProfile(draft || {});
    if (c.errors.length) return fail(c.errors[0]);
    var p = profileOf(l);
    p.draft = c.value; p.saved_at = now();
    return ok({ saved_at: iso(p.saved_at) });
  };
  api.publishProfile = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    if (!canProfile(g, l)) return fail('forbidden');
    var p = profileOf(l);
    if (!p.draft) return fail('nothing_to_publish');
    var known = p.published.photos.concat(p.published.cover ? [p.published.cover] : []);
    var isNew = function (u) { return u && known.indexOf(u) === -1 && !/^\/cafes\/assets\/photos\//.test(u); };
    var fresh = p.draft.photos.filter(isNew).concat(isNew(p.draft.cover) ? [p.draft.cover] : []);
    p.pending_photos = p.pending_photos.concat(fresh.filter(function (u) { return p.pending_photos.indexOf(u) === -1; }));
    var pub = copy(p.draft);
    pub.photos = pub.photos.filter(function (u) { return !isNew(u); });
    if (isNew(pub.cover)) pub.cover = p.published.cover;
    p.published = pub; p.draft = null; p.published_at = now();
    audit(l.business_id, g.user, 'profile.published', 'Published profile changes for ' + l.name + (fresh.length ? '; ' + fresh.length + ' new photo(s) waiting for review.' : '.'));
    return ok({ published_at: iso(p.published_at), pending_photos: fresh.length });
  };
  api.discardProfileDraft = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    if (!canProfile(g, l)) return fail('forbidden');
    profileOf(l).draft = null;
    return ok();
  };
  api.markPreviewSeen = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    if (!canProfile(g, l)) return fail('forbidden');
    profileOf(l).preview_seen = true;
    return ok();
  };

  /* Set-up checklist, worked out from real state so it can't drift. */
  api.checklist = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId); if (!m || !can(m, 'profile')) return fail('forbidden');
    var ls = scopeLocations(m);
    var team = db.members.filter(function (x) { return x.business_id === businessId && x.role !== 'owner' && x.status !== 'revoked'; }).length;
    return ok({ locations: ls.map(function (l) {
      var p = profileOf(l), v = p.draft || p.published, pub = p.published;
      var item = function (id, done, saved) { return { id: id, done: done, draft_only: !done && saved }; };
      var hasHours = function (x) { return DAYS.some(function (k) { return x.hours[k].length; }) && !!x.hours_confirmed; };
      return { id: l.id, name: l.name, items: [
        item('story', !!(pub.story && pub.story.length >= 40), !!(v.story && v.story.length >= 40)),
        item('cover', !!pub.cover || p.pending_photos.length > 0, !!v.cover),
        item('menu', pub.menu.some(function (s) { return s.items.length; }), v.menu.some(function (s) { return s.items.length; })),
        item('hours', hasHours(pub), hasHours(v)),
        item('links', Object.keys(pub.links).length > 0, Object.keys(v.links).length > 0),
        item('team', team > 0, false),
        item('preview', !!p.preview_seen, false),
      ] };
    }) });
  };

  /* ==================================================================
     CAFÉ INSIGHTS (free). Aggregates only; anything under 5 people is
     shown as "fewer than 5" so no one can be picked out.
     ================================================================== */
  api.insights = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'insights') || !inScope(m, locationId)) return fail('forbidden');
    return ok(copy(Seed.insights(l.id, now())));
  };

  /* ==================================================================
     CLAIMS. Café search, sign-up and ownership claims.
     ================================================================== */
  api.searchCafes = function (q) {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return ok({ results: [] });
    if (q.length > 60) return fail('invalid_search');
    var me = currentUserId();
    return ok({ results: db.directory.filter(function (c) { return (c.name + ' ' + c.address).toLowerCase().indexOf(q) !== -1; }).slice(0, 8).map(function (c) {
      var mine = me && db.claims.filter(function (x) { return x.user_id === me && x.cafe_id === c.id && x.status !== 'rejected'; })[0];
      return { id: c.id, name: c.name, address: c.address, claimed: c.claimed, my_claim: mine ? mine.status : null, cupds: c.cupds };
    }) });
  };
  api.cafe = function (cafeId) {
    var c = find(db.directory, cafeId); if (!c) return fail('not_found');
    return ok({ cafe: copy(c) });
  };
  api.signUp = function (name, email, password) {
    email = String(email || '').trim().toLowerCase();
    name = String(name || '').trim();
    if (name.length < 2) return fail('invalid_name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('invalid_email');
    if (String(password || '').length < 8) return fail('weak_password');
    if (db.users.some(function (u) { return u.email === email; })) return fail('email_in_use');
    var u = { id: uid('u'), email: email, name: name, username: null };
    db.users.push(u); db.testAccounts.push(u.id);
    db.passwords = db.passwords || {}; db.passwords[u.id] = password;
    store.setItem(SESSION_KEY, JSON.stringify({ user_id: u.id, expires: now() + 12 * 3600000 }));
    return ok({ user: { id: u.id, email: u.email, name: u.name } });
  };
  api.submitClaim = function (f) {
    var g = guard(); if (g.error) return g.error;
    f = f || {};
    var c = find(db.directory, f.cafe_id); if (!c) return fail('not_found');
    if (c.claimed) return fail('already_claimed');
    if (db.claims.some(function (x) { return x.user_id === g.user && x.cafe_id === c.id && x.status !== 'rejected'; })) return fail('claim_exists');
    var name = String(f.business_name || '').trim(), em = String(f.business_email || '').trim().toLowerCase();
    if (name.length < 2 || name.length > 80) return fail('invalid_business_name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) return fail('invalid_email');
    if (['owner', 'manager', 'other'].indexOf(f.role) === -1) return fail('invalid_role');
    if (!f.confirm) return fail('confirm_required');
    if (rateHit('claim:' + g.user, 24 * 60 * MIN, 5)) return fail('rate_limited');
    var claim = { id: uid('claim'), user_id: g.user, cafe_id: c.id, cafe_name: c.name, address: c.address, business_name: name, business_email: em,
      role: f.role, phone: String(f.phone || '').slice(0, 20), evidence: String(f.evidence || '').slice(0, 200), note: String(f.note || '').slice(0, 500),
      status: 'pending', submitted_at: now() };
    db.claims.push(claim);
    return ok({ claim: copy(claim) });
  };

  /* onboarding: my claims, progress, the steps the real system does for you */
  api.myClaims = function () {
    var g = guard(); if (g.error) return g.error;
    return ok({ claims: db.claims.filter(function (c) { return c.user_id === g.user; }).map(function (c) {
      var l = db.locations.filter(function (x) { return x.cafe_id === c.cafe_id; })[0];
      var x = copy(c); x.submitted_at = iso(c.submitted_at); x.business_id = c.status === 'approved' && l ? l.business_id : null; x.location_id = c.status === 'approved' && l ? l.id : null; return x;
    }) });
  };
  api.onboarding = function () {
    var g = guard(); if (g.error) return g.error;
    return ok({ state: JSON.parse(JSON.stringify(db.onboarding[g.user] || { step: 0, done: {} })) });
  };
  api.saveOnboarding = function (state) {
    var g = guard(); if (g.error) return g.error;
    db.onboarding[g.user] = JSON.parse(JSON.stringify(state));
    return ok();
  };
  api.joinCode = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!can(m, 'programme')) return fail('forbidden');
    return ok({ join_code: l.join_code, cafe_name: l.name, business_name: find(db.businesses, l.business_id).name });
  };

  /* loyalty_issue_practice_code / loyalty_reset_practice_card */
  api.issuePracticeCode = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'scan') || !inScope(m, locationId)) return fail('forbidden');
    var c = practiceCustomer(g.user);
    var t = issueToken(c.id, { business_id: l.business_id });
    return ok({ token_id: t.id, code: t.code, manual_code: t.manual.slice(0, 4) + ' ' + t.manual.slice(4), expires_at: new Date(t.expires_at).toISOString(), practice: true });
  };
  api.resetPracticeCard = function (locationId, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var l = loc(locationId); if (!l) return fail('not_found');
      var m = membership(g.user, l.business_id);
      if (!m || !can(m, 'scan') || !inScope(m, locationId)) return fail('forbidden');
      var card = cardFor(l.business_id, 'practice-' + g.user);
      if (card) card.balance = 0;
      return ok({ balance: 0 });
    });
  };
  /* business_regenerate_join_code */
  api.regenerateJoinCode = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'programme.edit') || !inScope(m, locationId)) return fail('forbidden');
    if (rateHit('joincode:' + locationId, 24 * 60 * MIN, 10)) return fail('rate_limited');
    var code; do { code = ''; for (var i = 0; i < 8; i++) code += CROCKFORD[Math.floor(Math.random() * 32)]; } while (db.locations.some(function (x) { return x.join_code === code; }));
    l.join_code = code;
    audit(l.business_id, g.user, 'join_code.regenerated', 'New countertop QR code for ' + l.name + '. Old posters stop working.');
    return ok({ join_code: code });
  };

  /* ------------------------------------------------- development only */
  api.dev = {
    reset: function () { db = Seed.build(); store.removeItem(SESSION_KEY); return push().then(function () { return ok(); }); },
    customers: function () { return ok({ customers: db.customers.slice(0, 4).map(function (c) { return { id: c.id, display_name: c.display_name, member_number: c.member_number }; }) }); },
    /* Stands in for the customer's loyalty_issue_customer_token(). Pushed so another device can scan it. */
    issueToken: function (customerId) { var t = issueToken(customerId); return push().then(function () { return { code: t.code, manual_code: t.manual.slice(0, 4) + ' ' + t.manual.slice(4), expires_at: t.expires_at }; }); },
    walletCode: function (customerId) { return 'CUPD:DEV:P1:' + customerId; },
    balances: function (customerId) {
      return db.cards.filter(function (c) { return c.customer_id === customerId; }).map(function (c) {
        var p = db.programmes[c.business_id]; return { business: find(db.businesses, c.business_id).name, balance: c.balance, stamps_required: p ? p.stamps_required : null };
      });
    },
    setFlag: function (v) { db.flag = v; return push(); },
    /* Stand in for the customer's Cupd. app (get_my_redemption_requests / loyalty_respond_redemption_request / loyalty_report_redemption). */
    pendingApprovals: function () {
      return db.approvals.map(settle).filter(function (a) { return a.status === 'pending'; }).map(function (a) {
        var c = customer(a.customer_id); return { id: a.id, customer: c.display_name, business: find(db.businesses, a.business_id).name, location: loc(a.location_id).name, reward_name: a.reward_name, expires_at: a.expires_at };
      });
    },
    respondApproval: function (requestId, approve) {
      var a = find(db.approvals, requestId); if (!a) return Promise.resolve(fail('not_found'));
      settle(a);
      if (a.status === 'expired') return Promise.resolve(fail('request_expired'));
      if (a.status !== 'pending') return Promise.resolve(fail('already_answered'));
      a.status = approve ? 'approved' : 'declined'; a.answered_at = now();
      return push().then(function () { return ok({ status: a.status }); });
    },
    reportRedemption: function (entryId, note) {
      var e = find(db.ledger, entryId); if (!e || e.type !== 'redeem') return Promise.resolve(fail('not_found'));
      var x = { id: uid('rep'), business_id: e.business_id, location_id: e.location_id, entry_id: e.id, customer_id: e.customer_id, note: String(note || '').slice(0, 300), status: 'open', reported_at: now() };
      db.reports.push(x);
      return push().then(function () { return ok({ report_id: x.id }); });
    },
    setApprovalFlag: function (v) { db.approvalFlag = v; return push(); },
    flag: function () { return db.flag; },
    failNext: function (kind) { failNext = kind; },
    takeFail: function () { var f = failNext; failNext = null; return f; },
    expireSubscription: function (locationId) { var s = db.subs[locationId]; if (s) { s.status = 'canceled'; s.cancel_at_period_end = false; } return push(); },
    restoreSubscription: function (locationId) { var s = db.subs[locationId]; if (s) { s.status = 'active'; s.cancel_at_period_end = false; } return push(); },
    setPastDue: function (locationId) {
      var s = db.subs[locationId], l = loc(locationId); if (!s) return push();
      s.status = 'past_due';
      (db.invoices[l.business_id] = db.invoices[l.business_id] || []).unshift({ number: 'TEST-OPEN', date: iso(now()), location: l.name, amount: treatsPrice(), status: 'open' });
      return push();
    },
    approveClaim: function (claimId) {
      var c = find(db.claims, claimId); if (!c) return Promise.resolve(fail('not_found'));
      c.status = 'approved'; c.reviewed_at = now();
      var d = find(db.directory, c.cafe_id); if (d) d.claimed = true;
      if (!db.locations.some(function (x) { return x.cafe_id === c.cafe_id; })) {
        var bid = 'b-' + c.cafe_id, lid = 'l-' + c.cafe_id;
        db.businesses.push({ id: bid, name: c.business_name || c.cafe_name, status: 'active', is_test: true, created_at: now() });
        db.locations.push({ id: lid, business_id: bid, cafe_id: c.cafe_id, name: c.cafe_name, address: c.address, join_code: 'NEW' + String(fnv(bid) % 100000).padStart(5, '0'), status: 'active' });
        db.members.push({ id: uid('m'), business_id: bid, user_id: c.user_id, role: 'owner', location_id: null, status: 'active', created_at: now() });
        db.brand[bid] = { display_name: c.cafe_name, logo: null, bg: '#111111', fg: '#F5F1E8', label: '#A88A63' };
        db.profiles[lid] = Seed.blankProfile({ id: lid, name: c.cafe_name, address: c.address }, d);
        audit(bid, null, 'business.created', 'Cupd. approved the claim for ' + c.cafe_name + '. Management access granted (simulated).');
      }
      return push().then(function () { return ok(); });
    },
    rejectClaim: function (claimId) { var c = find(db.claims, claimId); if (c) { c.status = 'rejected'; c.reviewed_at = now(); } return push(); },
    approvePhotos: function (locationId) {
      var p = db.profiles[locationId]; if (!p) return push();
      p.pending_photos.forEach(function (u) { if (!p.published.cover) p.published.cover = u; else p.published.photos.push(u); });
      p.pending_photos = [];
      return push();
    },
    refund: function (locationId) {
      var l = loc(locationId); if (!l) return push();
      audit(l.business_id, null, 'billing.refund', 'Refund issued in Stripe for ' + l.name + '. Treats stays on until the subscription ends (simulated).');
      return push();
    },
    isDemo: function () { return DEMO; },
    clearCooldowns: function () { db.ledger.forEach(function (e) { if (e.created_at > now() - 24 * 60 * MIN) e.created_at -= 24 * 60 * MIN; }); return push(); },
    syncing: function () { return !!sync.available; },
  };

  load();
  window.CupdBizDemo = DEMO;
  window.CupdBizFixtures = {
    api: api,
    ready: function () { return pull(); },
    pull: pull,
    push: push,
    reloadLocal: load,
  };
})();
