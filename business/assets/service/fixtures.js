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
  var KEY = DEMO ? 'cupd-demo-db-v6' : 'cupd-biz-dev-db-v6';
  var SESSION_KEY = 'cupd-biz-dev-session';
  var SYNC_URL = '/__dev/fixture-db';
  var MIN = 60000;
  var Seed = window.CupdBizFixtureSeed;

  /* Contract v2 §4: roles are per café. */
  var EDITOR = ['profile.edit', 'media.manage', 'insights.view', 'profile.history'];
  var STAFF = ['loyalty.scan', 'loyalty.stamp', 'loyalty.redeem', 'loyalty.reverse_own', 'activity.view_own'];
  var PERMS = {
    owner: EDITOR.concat(STAFF, ['team.manage', 'billing.view', 'billing.manage', 'loyalty.configure', 'loyalty.reverse_any', 'activity.view_all', 'audit.view']),
    editor: EDITOR.slice(),
    barista: STAFF.slice(),
  };
  var ROLES = ['owner', 'editor', 'barista'];
  var LIMITS = { stampsRequired: [2, 50], rewardCost: [1, 50], perVisit: [1, 10], cooldown: [0, 240], dailyCap: [1, 50], rewards: 10, terms: 2000, eligible: 300, name: 60 };

  /* ---------------------------------------------------------------- store */
  var db = null;
  var sync = { available: null };
  var failNext = null;

  function load() {
    try { db = JSON.parse(store.getItem(KEY) || 'null'); } catch (e) { db = null; }
    if (!db || db.version !== 5) { db = Seed.build(); save(); }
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
        if (remote && remote.version === 5) { db = remote; save(); }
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
  function flagOn(v, userId) {
    if (v === 'on') return true;
    if (v === 'allowlist') return db.testAccounts.indexOf(userId) !== -1;
    return false;
  }
  function featureOk(userId) { return flagOn(db.flag, userId); }
  /* The guards real functions start with: business_loyalty (Treats) and
     cafe_management (profile, media, team, claims, memberships). */
  function guard() {
    var u = currentUserId();
    if (!u) return { error: fail('not_signed_in') };
    if (!featureOk(u)) return { error: fail('feature_unavailable') };
    return { user: u };
  }
  function guardCm() {
    var u = currentUserId();
    if (!u) return { error: fail('not_signed_in') };
    if (!flagOn(db.cmFlag, u)) return { error: fail('feature_unavailable') };
    return { user: u };
  }
  function membership(userId, businessId) {
    return db.members.filter(function (m) { return m.user_id === userId && m.business_id === businessId && m.status === 'active'; })[0] || null;
  }
  function can(m, perm) { return !!m && PERMS[m.role].indexOf(perm) !== -1; }
  function scopeLocations(m) {
    return db.locations.filter(function (l) { return l.business_id === m.business_id; });
  }
  function locOfCafe(cafeId) { return db.locations.filter(function (l) { return l.cafe_id === cafeId; })[0] || null; }
  function cardRef(card) {
    var h = fnv(card.id + ':' + card.business_id), r = '';
    for (var i = 0; i < 6; i++) { r += CROCKFORD[h % 32]; h = Math.floor(h / 32) ^ fnv(r + card.id); h = h >>> 0; }
    return r;
  }
  function inScope(m, locationId) { return scopeLocations(m).some(function (l) { return l.id === locationId; }); }

  /* Treats state per café (contract §11.1, §11.3):
       active / past_due  stamps and rewards
       honour             30 days after Treats ends: rewards only
       paused             balances kept, nothing at the counter
       none               never subscribed */
  var GRACE = 3 * 24 * 60 * MIN, GRACE_PAST_DUE = 7 * 24 * 60 * MIN, HONOUR = 30 * 24 * 60 * MIN;
  function treats(businessId) {
    var s = db.subs[businessId];
    if (!s) return { state: 'none' };
    var pe = new Date(s.current_period_end).getTime();
    var ended = s.status === 'canceled' ? (s.ended_at || pe) : (s.cancel_at_period_end && pe < now() ? pe : null);
    if (ended == null) return { state: s.status === 'past_due' ? 'past_due' : 'active', sub: s, current_period_end: s.current_period_end, cancel_at_period_end: !!s.cancel_at_period_end };
    var end = ended + (s.was_past_due ? GRACE_PAST_DUE : GRACE), honourUntil = end + HONOUR;
    var state = now() < end ? 'active' : now() < honourUntil ? 'honour' : 'paused';
    return { state: state, sub: s, current_period_end: s.current_period_end, cancel_at_period_end: !!s.cancel_at_period_end, treats_end: new Date(end).toISOString(), honour_until: new Date(honourUntil).toISOString() };
  }
  function bizOf(locationId) { var l = loc(locationId); return l ? l.business_id : null; }
  function entitled(locationId) { var b = bizOf(locationId); return !!b && ['active', 'past_due'].indexOf(treats(b).state) !== -1; }
  function canRedeemState(locationId) { var b = bizOf(locationId); return !!b && ['active', 'past_due', 'honour'].indexOf(treats(b).state) !== -1; }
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
    if (u.email_confirmed === false) return fail('email_not_confirmed');
    store.setItem(SESSION_KEY, JSON.stringify({ user_id: u.id, expires: now() + 12 * 3600000 }));
    return ok({ user: { id: u.id, email: u.email, name: u.name } });
  };
  api.signOut = function () { store.removeItem(SESSION_KEY); return ok(); };
  api.session = function () {
    var id = currentUserId(); var u = id && user(id);
    return ok({ user: u ? { id: u.id, email: u.email, name: u.name } : null });
  };

  /* get_my_cafe_memberships() + get_my_features(). Each café is one business with one location. */
  function membershipJson(m) {
    var b = find(db.businesses, m.business_id), l = scopeLocations(m)[0], t = treats(b.id);
    return {
      id: b.id, business_id: b.id, name: b.name, cafe_id: l.cafe_id, cafe_name: b.name, cafe_address: l.address, address: l.address, location_id: l.id,
      is_test: b.is_test, role: m.role, permissions: PERMS[m.role].slice(),
      treats: { enabled: ['active', 'past_due', 'honour'].indexOf(t.state) !== -1, state: t.state },
      locations: [{ id: l.id, name: b.name, address: l.address, entitled: entitled(l.id), treats_state: t.state }],
      payment_problem: m.role === 'owner' && t.state === 'past_due',
      programme_status: db.programmes[b.id] ? db.programmes[b.id].status : 'none',
    };
  }
  function openInvitesFor(email) {
    return db.invitations.filter(function (i) { return i.status === 'open' && i.expires_at > now() && i.email === String(email).toLowerCase(); });
  }
  api.me = function () {
    var u0 = currentUserId();
    if (!u0) return fail('not_signed_in');
    if (!flagOn(db.cmFlag, u0) && !featureOk(u0)) return fail('feature_unavailable');
    var u = user(u0);
    var list = db.members.filter(function (m) { return m.user_id === u0 && m.status === 'active'; }).map(membershipJson);
    var invites = openInvitesFor(u.email).map(function (i) { return { invitation_id: i.id, cafe_name: find(db.businesses, i.business_id).name, role: i.role, expires_at: iso(i.expires_at) }; });
    var notices = (db.notices || []).filter(function (n) { return n.user_id === u0 && !n.dismissed; }).map(function (n) {
      return { notice_id: n.id, kind: n.kind, cafe_id: n.cafe_id, cafe_name: n.cafe_name, created_at: iso(n.created_at) };
    });
    return ok({ user: { id: u.id, email: u.email, name: u.name, username: u.username, email_confirmed: u.email_confirmed !== false }, businesses: list, memberships: list, invitations: invites, invites: invites.length, notices: notices });
  };
  /* business_notice_dismiss(p_notice_id): only your own notice; repeat is fine. */
  api.dismissNotice = function (id) {
    var u0 = currentUserId();
    if (!u0) return fail('not_signed_in');
    var n = (db.notices || []).filter(function (x) { return x.id === id && x.user_id === u0; })[0];
    if (!n) return fail('not_found');
    n.dismissed = true; save();
    return ok({});
  };
  api.features = function () {
    var u = currentUserId();
    return ok({ cafe_management: !!u && flagOn(db.cmFlag, u), business_loyalty: !!u && featureOk(u), wallet_passes: !!u && featureOk(u),
      wallet_approval: !!u && flagOn(db.approvalFlag, u), public_cafe_profiles: false });
  };

  /* loyalty_scan(code, location) */
  api.scan = function (code, locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'loyalty.scan') || !inScope(m, locationId)) return fail('forbidden');
    var ts = treats(l.business_id).state;
    if (ts === 'none') return fail('not_entitled');
    if (ts === 'paused') return fail('honour_period_ended');
    var honour = ts === 'honour';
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
    if (!card && honour) return fail('treats_paused');           // no new members while Treats is ending
    if (!card && !practice && db.askToJoin) return askToJoin(l, prog, c, g.user);   // t-16: the customer confirms on their phone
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
    var allowed = honour || cooldown > 0 ? 0 : Math.max(0, Math.min(prog.max_stamps_per_visit, prog.daily_cap - today));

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
      daily_cap_reached: !honour && cooldown === 0 && allowed === 0,
      treats_state: ts,
      honour_until: ts === 'honour' ? treats(l.business_id).honour_until : null,
      card_ref: cardRef(card),
      rewards: rewardsJson(l.business_id, card.balance),
    });
  };

  function liveSession(sessionId, userId, forRedeem) {
    var s = find(db.sessions, sessionId);
    if (!s || s.staff_user_id !== userId) return { error: fail('not_found') };
    if (s.expires_at < now()) return { error: fail('session_expired') };
    var m = membership(userId, s.business_id);
    if (!m || !can(m, 'loyalty.scan') || !inScope(m, s.location_id)) return { error: fail('forbidden') };   // re-checked on every action
    var st = treats(s.business_id).state;
    if (st === 'none') return { error: fail('not_entitled') };
    if (st === 'paused') return { error: fail('honour_period_ended') };
    if (st === 'honour' && !forRedeem) return { error: fail('treats_paused') };
    return { s: s, card: find(db.cards, s.card_id) };
  }

  /* loyalty_add_stamps(session, n, idempotency_key), and t-14's
     loyalty_universal_add_stamps: the same rules, each for its own kind of
     session (the real ones live in different tables). */
  function stamper(universal) {
    return function (sessionId, count, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var x = liveSession(sessionId, g.user); if (x.error) return x.error;
      if (!!x.s.universal !== universal) return fail('session_not_found');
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
  }
  api.addStamps = stamper(false);
  api.universalAddStamps = stamper(true);

  /* loyalty_redeem_reward(session, reward, idempotency_key) */
  api.redeem = function (sessionId, rewardId, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var x = liveSession(sessionId, g.user, true); if (x.error) return x.error;
      var prog = db.programmes[x.s.business_id];
      if (x.s.universal) return fail('session_not_found');               // universal sessions are a different kind (t-14)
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
      var x = liveSession(sessionId, g.user, true); if (x.error) return x.error;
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
      if (!m || !can(m, 'loyalty.scan') || !inScope(m, a.location_id)) return fail('forbidden');
      if (!canRedeemState(a.location_id)) return fail(treats(a.business_id).state === 'paused' ? 'honour_period_ended' : 'not_entitled');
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
  /* ---- t-14: the universal Cupd. code (CUPD:U1:<20 Crockford>) ----
     One static, non-personal code per customer, in the app and on the
     Wallet pass. A scan only adds stamps. A customer new to the café, and
     every treat, are confirmed by the customer on their phone (a prompt).
     Fixture codes all start DEV0, so they are recognisably fictional. */
  var JOIN_TTL = 3 * MIN, TREAT_TTL = 90 * 1000;
  function normaliseUniversal(code) {
    var v = String(code == null ? '' : code).trim().toUpperCase().replace(/^CUPD:U1:/, '').replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    return /^[0-9A-HJKMNP-TV-Z]{20}$/.test(v) ? v : null;
  }
  function universalOf(customerId) {
    db.uids = db.uids || {};
    if (!db.uids[customerId]) { var v = 'DEV0'; for (var i = 0; i < 16; i++) v += CROCKFORD[Math.floor(Math.random() * 32)]; db.uids[customerId] = v; }
    return db.uids[customerId];
  }
  function stampWindow(card, prog) {
    var mine = db.ledger.filter(function (e) { return e.card_id === card.id && e.type === 'stamp' && !e.reversed; });
    var last = mine.length ? mine[mine.length - 1].created_at : 0;
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    return { cooldown: Math.max(0, Math.ceil((last + prog.cooldown_minutes * MIN - now()) / 1000)),
      today: mine.filter(function (e) { return e.created_at >= dayStart.getTime(); }).reduce(function (t, e) { return t + e.stamp_delta; }, 0) };
  }
  function promptCustomer(c) { return { username: c.username, display_name: c.display_name, avatar_url: null }; }
  function settlePrompt(p) { if (p.status === 'pending' && p.expires_at <= now()) { p.status = 'cancelled'; p.fail_code = 'expired'; p.responded_at = now(); } return p; }
  /* One open join prompt per customer per café: a second scan returns the same one. */
  function askToJoin(l, prog, c, staffId) {
    db.prompts = db.prompts || [];
    var open = db.prompts.map(settlePrompt).filter(function (p) { return p.kind === 'join' && p.status === 'pending' && p.customer_id === c.id && p.business_id === l.business_id; })[0];
    if (!open) {
      open = { id: uid('prompt'), kind: 'join', customer_id: c.id, business_id: l.business_id, location_id: l.id, program_id: prog.id || l.business_id, staff_user_id: staffId,
        status: 'pending', created_at: now(), expires_at: now() + JOIN_TTL, session_id: null, entry_id: null, card_id: null, reward_id: null, fail_code: null };
      db.prompts.push(open);
    }
    return fail('join_requested', { prompt_id: open.id, customer: promptCustomer(c) });
  }
  function universalSession(l, card, c, staffId, source) {
    var s = { id: uid('usess'), universal: true, business_id: l.business_id, location_id: l.id, card_id: card.id, customer_id: c.id, staff_user_id: staffId,
      source: source === 'wallet' ? 'wallet' : 'universal', practice: false, expires_at: now() + 2 * MIN, stamped: false, redeemed: false };
    db.sessions = db.sessions.filter(function (x) { return x.expires_at > now() - 10 * MIN; });
    db.sessions.push(s);
    return s;
  }
  /* The same keys the scanner reads from a 60-second scan, plus kind 'universal'. */
  function universalJson(s) {
    var prog = db.programmes[s.business_id], card = find(db.cards, s.card_id), c = customer(s.customer_id), t = treats(s.business_id), w = stampWindow(card, prog);
    var allowed = s.stamped || t.state !== 'active' || w.cooldown > 0 ? 0 : Math.max(0, Math.min(prog.max_stamps_per_visit, prog.daily_cap - w.today));
    return ok({ kind: 'universal', session_id: s.id, session_expires_at: new Date(s.expires_at).toISOString(), source: s.source, practice: false,
      can_redeem: false, redeem_via: 'customer_approval', treats_state: t.state, honour_until: t.state === 'honour' ? t.honour_until : null,
      eligible_purchases: prog.eligible_purchases || null, customer: { id: c.id, username: c.username, display_name: c.display_name, avatar_url: null },
      card: { card_id: card.id, balance: card.balance, stamps_required: prog.stamps_required, lifetime_stamps: card.lifetime_stamps, new_card: card.lifetime_stamps === 0 && card.lifetime_redemptions === 0 },
      stamps_allowed_now: allowed, cooldown_seconds_remaining: w.cooldown, daily_cap_reached: t.state === 'active' && w.cooldown === 0 && allowed === 0,
      card_ref: cardRef(card), rewards: rewardsJson(s.business_id, card.balance) });
  }
  /* loyalty_scan_universal(code, location, source) */
  api.scanUniversal = function (code, locationId, source) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'loyalty.scan') || !inScope(m, locationId)) return fail('forbidden');
    var ts = treats(l.business_id).state;
    if (ts === 'none') return fail('not_entitled');
    if (ts === 'paused') return fail('honour_period_ended');
    var prog = db.programmes[l.business_id];
    if (!prog || prog.status !== 'active') return fail('no_active_program');
    if (rateHit('scan:' + g.user, 10 * MIN, 60)) return fail('rate_limited', { retry_after_seconds: 600 });
    var v = normaliseUniversal(code);
    if (!v) return fail('invalid_code');
    if (v.indexOf('DEV0') !== 0) return fail('invalid_code', { hint: 'real_code_in_dev' });
    var cid = Object.keys(db.uids || {}).filter(function (k) { return db.uids[k] === v; })[0], c = cid && customer(cid);
    if (!c || c.practice) return fail('invalid_code');                    // same answer for unknown and reset codes
    if (rateHit('uscan:' + c.id + ':' + l.business_id, 10 * MIN, 6)) return fail('rate_limited', { retry_after_seconds: 600 });
    var card = cardFor(l.business_id, c.id);
    if (!card) return ts === 'active' ? askToJoin(l, prog, c, g.user) : fail('treats_paused');
    return universalJson(universalSession(l, card, c, g.user, source));
  };
  /* loyalty_universal_request_redeem(session, reward, idempotency_key) */
  api.universalRequestRedeem = function (sessionId, rewardId, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var x = liveSession(sessionId, g.user, true); if (x.error) return x.error;
      if (!x.s.universal) return fail('session_not_found');
      var r = find(db.rewards, rewardId);
      if (!r || r.business_id !== x.s.business_id || r.status !== 'active') return fail('reward_not_found');
      if (x.card.balance < r.stamps_cost) return fail('insufficient_stamps', { balance: x.card.balance, stamps_cost: r.stamps_cost });
      db.prompts = db.prompts || [];
      db.prompts.forEach(function (p) { if (p.kind === 'redeem' && p.status === 'pending' && p.customer_id === x.s.customer_id && p.business_id === x.s.business_id) { p.status = 'cancelled'; p.fail_code = 'replaced'; p.responded_at = now(); } });
      var p = { id: uid('prompt'), kind: 'redeem', customer_id: x.s.customer_id, business_id: x.s.business_id, location_id: x.s.location_id, staff_user_id: g.user,
        card_id: x.card.id, reward_id: r.id, status: 'pending', created_at: now(), expires_at: now() + TREAT_TTL, session_id: null, entry_id: null, fail_code: null };
      db.prompts.push(p);
      return ok({ duplicate: false, prompt_id: p.id, expires_in_seconds: 90 });
    });
  };
  /* loyalty_prompt_status(prompt): only the staff member who asked */
  api.promptStatus = function (promptId) {
    var g = guard(); if (g.error) return g.error;
    var p = find(db.prompts || [], promptId);
    if (!p || p.staff_user_id !== g.user) return fail('not_found');
    var m = membership(g.user, p.business_id);
    if (!m || !can(m, 'loyalty.scan')) return fail('forbidden');
    if (p.kind === 'join' && p.status === 'accepted') { var sj = universalJson(find(db.sessions, p.session_id)); delete sj.ok; return ok({ kind: 'join', status: 'accepted', session: sj }); }
    var r = p.reward_id && find(db.rewards, p.reward_id), card = p.card_id && find(db.cards, p.card_id);
    return ok({ kind: p.kind, status: p.status === 'pending' && p.expires_at <= now() ? 'expired' : p.status, fail_code: p.fail_code, entry_id: p.entry_id,
      reward_name: r ? r.name : null, balance: card ? card.balance : null, expires_at: new Date(p.expires_at).toISOString() });
  };
  /* treats-prompt-push and treats-wallet notify: nothing to send in development. */
  api.promptPush = function (promptId) { return ok({ sent: false, prompt_id: promptId }); };
  api.walletNotify = function (cardId) { return ok({ sent: false, card_id: cardId }); };

  /* loyalty_set_wallet_approval(business, enabled): business-wide owners and managers */
  api.setWalletApproval = function (businessId, enabled) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'loyalty.configure')) return fail('forbidden');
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
    if (!can(m, 'loyalty.reverse_any')) return fail('forbidden');
    var scope = scopeLocations(m).map(function (l) { return l.id; });
    status = status || 'open';
    return ok({ reports: db.reports.filter(function (x) { return x.business_id === businessId && scope.indexOf(x.location_id) !== -1 && (status === 'all' || x.status === status); })
      .sort(function (a, b) { return b.reported_at - a.reported_at; }).map(function (x) {
        var e = find(db.ledger, x.entry_id), st = user(e.staff_user_id);
        return { report_id: x.id, entry_id: x.entry_id, note: x.note, status: x.status, reported_at: new Date(x.reported_at).toISOString(), reward_name: e.reward_name,
          redeemed_at: new Date(e.created_at).toISOString(), location_id: e.location_id, location_name: loc(e.location_id).name, staff_username: st ? st.username : null,
          card_ref: cardRef(find(db.cards, e.card_id)), reversed: !!e.reversed };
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
      if (can(m, 'loyalty.reverse_any')) { if (now() - e.created_at > 30 * 24 * 60 * MIN) return fail('too_old'); }
      else if (can(m, 'loyalty.reverse_own')) { if (e.staff_user_id !== g.user) return fail('forbidden'); if (now() - e.created_at > 15 * MIN) return fail('too_old'); }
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
    if (!can(m, 'activity.view_all') && !can(m, 'activity.view_own')) return fail('forbidden');
    var barista = !can(m, 'activity.view_all');
    var scope = scopeLocations(m).map(function (l) { return l.id; });
    var ref = String(f.card_ref == null ? '' : f.card_ref).trim().toUpperCase().replace(/^#/, '');
    if (!/^[A-Z0-9]{6}$/.test(ref)) ref = null;   // as the server: anything else means no filter
    var rows = db.ledger.filter(function (e) {
      if (e.business_id !== businessId || scope.indexOf(e.location_id) === -1) return false;
      if (e.practice && !f.include_practice) return false;
      if (barista && (e.staff_user_id !== g.user || e.created_at < now() - 12 * 60 * MIN)) return false;
      if (f.location_id && e.location_id !== f.location_id) return false;
      if (f.types && f.types.length && f.types.indexOf(e.type) === -1) return false;
      if (f.staff_user_id && e.staff_user_id !== f.staff_user_id) return false;
      if (f.from && e.created_at < f.from) return false;
      if (f.to && e.created_at > f.to) return false;
      if (ref && cardRef(find(db.cards, e.card_id)) !== ref) return false;   // v2.5.0 p_card_ref
      return true;
    }).sort(function (a, b) { return b.created_at - a.created_at || b.id - a.id; });
    var start = f.cursor || 0, limit = Math.min(f.limit || 50, 100);
    var page = rows.slice(start, start + limit).map(function (e) {
      var s = user(e.staff_user_id), l = loc(e.location_id);
      return { id: e.id, type: e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name || null, reverses_entry_id: e.reverses_entry_id || null, reason: e.reason || null,
        created_at: new Date(e.created_at).toISOString(), balance_after: e.balance_after, reversed: !!e.reversed, source: e.source || null, via: e.via || null, practice: !!e.practice,
        card_ref: cardRef(find(db.cards, e.card_id)),
        staff: s ? { id: s.id, name: s.name, username: s.username } : null, location: { id: l.id, name: l.name } };
    });
    return ok({ entries: page, total: rows.length, next_cursor: start + limit < rows.length ? start + limit : null });
  };

  api.auditEntries = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'audit.view')) return fail('forbidden');
    return ok({ entries: db.audit.filter(function (a) { return a.business_id === businessId; }).sort(function (a, b) { return b.created_at - a.created_at; }).slice(0, 100).map(function (a) {
      var u = user(a.actor); return { id: a.id, action: a.action, detail: a.detail, actor: u ? u.name : 'Cupd.', created_at: new Date(a.created_at).toISOString() };
    }) });
  };

  /* business_loyalty_stats(business, location, from, to) + additive keys */
  api.stats = function (businessId, f) {
    var g = guard(); if (g.error) return g.error;
    f = f || {};
    var m = membership(g.user, businessId);
    if (!can(m, 'activity.view_all')) return fail('forbidden');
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
      var S = perStaff[e.staff_user_id] = perStaff[e.staff_user_id] || { staff: user(e.staff_user_id) ? '@' + user(e.staff_user_id).username : '—', stamps: 0, redemptions: 0, reversals: 0 };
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

  /* business_treats_summary(business, from, to): counts only (§11.5). No
     names anywhere outside a live scan. */
  api.treatsSummary = function (businessId, from, to) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'activity.view_all')) return fail('forbidden');
    to = to || now(); from = from || to - 28 * 24 * 60 * MIN;
    var minCost = Math.min.apply(null, db.rewards.filter(function (r) { return r.business_id === businessId && r.status === 'active'; }).map(function (r) { return r.stamps_cost; }).concat([999]));
    var cards = db.cards.filter(function (c) { return c.business_id === businessId && !c.practice; });
    var inRange = db.ledger.filter(function (e) { return e.business_id === businessId && !e.practice && e.created_at >= from && e.created_at <= to; });
    var active = {}; inRange.forEach(function (e) { if (e.type === 'stamp' && !e.reversed) active[e.card_id] = 1; });
    var lapsed = cards.filter(function (c) { return c.last_visit && c.last_visit < now() - 30 * 24 * 60 * MIN; }).length;
    /* §11.5: percentage of stamps_required, as of now. */
    var bands = [0, 0, 0, 0, 0];
    var req = (db.programmes[businessId] || {}).stamps_required || 8;
    cards.forEach(function (c) { var f = c.balance / req; bands[f >= 1 ? 4 : f >= 0.75 ? 3 : f >= 0.5 ? 2 : f >= 0.25 ? 1 : 0]++; });
    return ok({ from: iso(from), to: iso(to), members_total: cards.length,
      new_members: cards.filter(function (c) { return c.created_at >= from && c.created_at <= to; }).length,
      active_members: Object.keys(active).length, lapsed_members: lapsed,
      rewards_ready: cards.filter(function (c) { return c.balance >= minCost; }).length,
      redemptions: inRange.filter(function (e) { return e.type === 'redeem' && !e.reversed; }).length,
      stamps_issued: inRange.filter(function (e) { return e.type === 'stamp' && !e.reversed; }).reduce(function (a, e) { return a + e.stamp_delta; }, 0),
      progress_bands: ['0-24', '25-49', '50-74', '75-99', '100'].map(function (k, i) { return { band: k, cards: bands[i] }; }) });
  };

  /* business_member_history(business, card_ref) */
  api.customerHistory = function (businessId, ref) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'activity.view_all')) return fail('forbidden');
    ref = String(ref || '').trim().toUpperCase().replace(/^#/, '');
    if (!/^[0-9A-Z]{6}$/.test(ref)) return fail('invalid_card_ref');
    var card = db.cards.filter(function (c) { return c.business_id === businessId && !c.practice && cardRef(c) === ref; })[0];
    if (!card) return fail('not_found');                    // never another café's card
    return ok({ card_ref: ref, card: { balance: card.balance, lifetime_stamps: card.lifetime_stamps, lifetime_redemptions: card.lifetime_redemptions, joined: iso(card.created_at) },
      rewards: rewardsJson(businessId, card.balance),
      entries: db.ledger.filter(function (e) { return e.card_id === card.id; }).sort(function (a, b) { return b.created_at - a.created_at; }).slice(0, 50).map(function (e) {
        var st = user(e.staff_user_id);
        return { id: e.id, type: e.type, stamp_delta: e.stamp_delta, reward_name: e.reward_name || null, reversed: !!e.reversed, created_at: iso(e.created_at), staff_username: st ? st.username : null };
      }) });
  };

  /* business_my_recent_activity (t-11): my own entries, last 7 days. */
  api.myRecentActivity = function (businessId, limit) {
    var g = guard(); if (g.error) return g.error;
    if (!membership(g.user, businessId)) return fail('forbidden');
    var since = Date.now() - 7 * 864e5;
    var r = api.ledger(businessId, { limit: 100, staff_user_id: g.user.id });
    if (!r.ok) return r;
    return ok({ entries: r.entries.filter(function (e) { return e.staff && e.staff.id === g.user.id && Date.parse(e.created_at) >= since; }).slice(0, limit || 20), total: null, next_cursor: null });
  };
  api.recentActivity = function (businessId, limit) {
    var r = api.ledger(businessId, { limit: limit || 8 });
    return r.ok ? ok({ entries: r.entries }) : r;
  };

  /* programme: loyalty_save_program / loyalty_save_reward. The card design
     (t-11, spec v1) is saved separately; the logo comes from the profile. */
  var DESIGN_ICONS = ['cup', 'takeaway', 'bean', 'heart', 'star', 'leaf', 'cookie', 'cupcake', 'flower'];
  var DEFAULT_DESIGN = { version: 1, stamp_icon: 'cup', card_colour: '#F5F1E8', accent_colour: '#111111', text_colour: '#111111', reward_text: null, show_logo: true };
  api.programme = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'loyalty.configure')) return fail('forbidden');
    var prog = JSON.parse(JSON.stringify(db.programmes[businessId] || null));
    if (prog) prog.design = prog.design || JSON.parse(JSON.stringify(DEFAULT_DESIGN));
    return ok({ programme: prog, design_icons: DESIGN_ICONS.slice(),
      rewards: db.rewards.filter(function (r) { return r.business_id === businessId && r.status === 'active'; }).sort(function (a, b) { return a.stamps_cost - b.stamps_cost; }),
      logo: programmeLogo(businessId),
      locations: db.locations.filter(function (l) { return l.business_id === businessId; }).map(function (l) { return { id: l.id, name: l.name, entitled: entitled(l.id) }; }),
      can_edit: can(m, 'loyalty.configure'), treats_state: treats(businessId).state });
  };
  api.saveProgramme = function (businessId, p) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'loyalty.configure')) return fail('forbidden');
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
      daily_cap: p.daily_cap, status: p.status, eligible_purchases: (p.eligible_purchases || '').trim(), terms: (p.terms || '').trim(), wallet_approval: !!prev.wallet_approval, design: prev.design || null, updated_at: now() };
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
  /* loyalty_save_card_design (t-11). Same refusals as the server; the
     colour rules come from treats-card.js, loaded on the page that saves. */
  api.saveCardDesign = function (businessId, design) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'loyalty.configure')) return fail('forbidden');
    var p = db.programmes[businessId];
    if (!p || p.status !== 'active') return fail('no_active_program');
    var TC = window.CupdTreatsCard;
    if (!TC || !design || typeof design !== 'object') return fail('invalid_design', { field: 'design' });
    if (typeof design.show_logo !== 'undefined' && typeof design.show_logo !== 'boolean') return fail('invalid_design', { field: 'show_logo' });
    var c = TC.check(design);
    if (!c.ok) { var extra = { field: c.field }; if (c.contrast != null) { extra.contrast = c.contrast; extra.minimum = c.minimum; } return fail(c.code, extra); }
    p.design = TC.resolve(design);
    audit(businessId, g.user, 'programme.design', 'Card design: ' + p.design.stamp_icon + ', ' + p.design.card_colour + ' / ' + p.design.accent_colour + '.');
    return ok({ design: JSON.parse(JSON.stringify(p.design)) });
  };
  function programmeLogo(businessId) {
    var l = db.locations.filter(function (x) { return x.business_id === businessId && x.cafe_id; })[0];
    var x = l && db.media.filter(function (y) { return y.cafe_id === l.cafe_id && y.status === 'ready' && y.kind === 'logo' && !y.hidden_reason && y.url; })[0];
    return x ? x.url : null;
  }

  /* ==================================================================
     TEAM AND INVITATIONS (contract §5). Owners manage the team. The
     invitation token only ever appears in the (simulated) email.
     ================================================================== */
  function maskEmail(e) { var p = String(e).split('@'); return p[0].charAt(0) + '•••@' + p[1]; }
  function activeOwners(businessId) { return db.members.filter(function (x) { return x.business_id === businessId && x.status === 'active' && x.role === 'owner'; }); }
  function inviteJson(i) { return { invitation_id: i.id, email_masked: maskEmail(i.email), role: i.role, invited_at: iso(i.created_at), expires_at: iso(i.expires_at) }; }
  function newToken() { return 'devtok-' + hex(40); }

  api.teamList = function (businessId) {
    var g = guardCm(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'team.manage')) return fail('forbidden');
    return ok({ me: m.id,
      members: db.members.filter(function (x) { return x.business_id === businessId && x.status === 'active'; }).map(function (x) {
        var u = user(x.user_id);
        return { member_id: x.id, user_id: u.id, username: u.username, display_name: u.name, avatar_url: null, role: x.role, joined_at: iso(x.created_at) };
      }),
      invitations: db.invitations.filter(function (i) { return i.business_id === businessId && i.status === 'open' && i.expires_at > now(); }).map(inviteJson) });
  };
  api.inviteByEmail = function (businessId, email, role) {
    var g = guardCm(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'team.manage')) return fail('forbidden');
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return fail('invalid_email');
    if (ROLES.indexOf(role) === -1) return fail('invalid_role');
    if (db.members.some(function (x) { return x.business_id === businessId && x.status === 'active' && user(x.user_id).email === email; })) return fail('already_member');
    if (db.invitations.some(function (i) { return i.business_id === businessId && i.email === email && i.status === 'open' && i.expires_at > now(); })) return fail('already_invited');
    if (openInvitesFor(email).length >= 3) return fail('rate_limited');
    if (role === 'editor' && editorSeats(businessId) >= EDITOR_LIMIT) return fail('editor_limit', { limit: EDITOR_LIMIT });
    if (role === 'owner' && ownerSeats(businessId) >= OWNER_LIMIT) return fail('owner_limit', { limit: OWNER_LIMIT });
    if (rateHit('invite:' + businessId, 24 * 60 * MIN, 20)) return fail('rate_limited');
    var i = { id: uid('inv'), business_id: businessId, email: email, role: role, invited_by: g.user, token: newToken(), status: 'open', created_at: now(), expires_at: now() + 7 * 24 * 60 * MIN };
    db.invitations.push(i);
    audit(businessId, g.user, 'team.invited', 'Invited ' + maskEmail(email) + ' as ' + role + '.');
    return ok({ invitation_id: i.id });
  };
  /* Contract v2.3.0: up to 2 Editors per café, free. Counts active
     editors plus open editor invitations; owners and Treats staff aren't
     counted. Refused with editor_limit {limit:2}. */
  var EDITOR_LIMIT = 2, OWNER_LIMIT = 3;   // v2.4.0: up to 3 Owners, same counting
  function ownerSeats(businessId, exceptInviteId) {
    return db.members.filter(function (x) { return x.business_id === businessId && x.status === 'active' && x.role === 'owner'; }).length +
      db.invitations.filter(function (i) { return i.business_id === businessId && i.role === 'owner' && i.status === 'open' && i.expires_at > now() && i.id !== exceptInviteId; }).length;
  }
  function editorSeats(businessId, exceptInviteId) {
    return db.members.filter(function (x) { return x.business_id === businessId && x.status === 'active' && x.role === 'editor'; }).length +
      db.invitations.filter(function (i) { return i.business_id === businessId && i.role === 'editor' && i.status === 'open' && i.expires_at > now() && i.id !== exceptInviteId; }).length;
  }
  function ownInvite(g, invitationId) {
    var i = find(db.invitations, invitationId); if (!i) return { error: fail('not_found') };
    if (!can(membership(g.user, i.business_id), 'team.manage')) return { error: fail('forbidden') };
    return { i: i };
  }
  api.resendInvitation = function (invitationId) {
    var g = guardCm(); if (g.error) return g.error;
    var x = ownInvite(g, invitationId); if (x.error) return x.error;
    if (x.i.status !== 'open') return fail('not_found');
    if (rateHit('resend:' + invitationId, 24 * 60 * MIN, 3)) return fail('rate_limited');
    x.i.token = newToken(); x.i.expires_at = now() + 7 * 24 * 60 * MIN;
    return ok();
  };
  api.revokeInvitation = function (invitationId) {
    var g = guardCm(); if (g.error) return g.error;
    var x = ownInvite(g, invitationId); if (x.error) return x.error;
    x.i.status = 'revoked';
    audit(x.i.business_id, g.user, 'team.invitation_revoked', 'Cancelled the invitation to ' + maskEmail(x.i.email) + '.');
    return ok();
  };
  api.setMemberRole = function (memberId, role) {
    var g = guardCm(); if (g.error) return g.error;
    var t = find(db.members, memberId); if (!t || t.status !== 'active') return fail('not_found');
    var m = membership(g.user, t.business_id);
    if (!can(m, 'team.manage')) return fail('forbidden');
    if (ROLES.indexOf(role) === -1) return fail('invalid_role');
    if (t.id === m.id) return fail('cannot_change_self');
    if (t.role === 'owner' && role !== 'owner' && activeOwners(t.business_id).length < 2) return fail('last_owner');
    if (role === 'editor' && t.role !== 'editor' && editorSeats(t.business_id) >= EDITOR_LIMIT) return fail('editor_limit', { limit: EDITOR_LIMIT });
    if (role === 'owner' && t.role !== 'owner' && ownerSeats(t.business_id) >= OWNER_LIMIT) return fail('owner_limit', { limit: OWNER_LIMIT });
    t.role = role;
    audit(t.business_id, g.user, 'team.role_changed', user(t.user_id).name + ' is now ' + role + '.');
    return ok();
  };
  api.removeMember = function (memberId) {
    var g = guardCm(); if (g.error) return g.error;
    var t = find(db.members, memberId); if (!t || t.status !== 'active') return fail('not_found');
    var m = membership(g.user, t.business_id);
    var self = m && m.id === t.id;
    if (!self && !can(m, 'team.manage')) return fail('forbidden');
    if (t.role === 'owner' && activeOwners(t.business_id).length < 2) return fail('last_owner');
    t.status = 'removed';
    audit(t.business_id, g.user, self ? 'team.left' : 'team.removed', (self ? user(t.user_id).name + ' left the team.' : 'Removed ' + user(t.user_id).name + '.'));
    return ok();
  };
  function tokenInvite(token) {
    var i = db.invitations.filter(function (x) { return x.token === token; })[0];
    if (!i || i.status !== 'open' || i.expires_at < now()) return null;
    return i;
  }
  function acceptCheck(g, i) {
    var u = user(g.user);
    if (rateHit('accept:' + g.user, 10 * MIN, 10)) return fail('rate_limited');
    if (u.email_confirmed === false) return fail('email_unverified');
    if (u.email !== i.email) return fail('email_mismatch');
    return null;
  }
  function join(g, i) {
    var existing = membership(g.user, i.business_id);
    if (!existing && i.role === 'editor' && editorSeats(i.business_id, i.id) >= EDITOR_LIMIT) return fail('editor_limit', { limit: EDITOR_LIMIT });
    if (!existing && i.role === 'owner' && ownerSeats(i.business_id, i.id) >= OWNER_LIMIT) return fail('owner_limit', { limit: OWNER_LIMIT });
    if (!existing) db.members.push({ id: uid('m'), business_id: i.business_id, user_id: g.user, role: i.role, status: 'active', created_at: now() });
    i.status = 'accepted'; i.token = null;
    audit(i.business_id, g.user, 'team.joined', user(g.user).name + ' accepted the invitation as ' + i.role + '.');
    return ok({ business_id: i.business_id });
  }
  api.invitationPreview = function (token) {
    var g = guardCm(); if (g.error) return g.error;
    var i = tokenInvite(token); if (!i) return fail('invalid_or_expired');
    return ok({ cafe_name: find(db.businesses, i.business_id).name, role: i.role, email_masked: maskEmail(i.email), expires_at: iso(i.expires_at) });
  };
  api.invitationAccept = function (token) {
    var g = guardCm(); if (g.error) return g.error;
    var i = tokenInvite(token);
    if (!i) { rateHit('accept:' + g.user, 10 * MIN, 10); return fail('invalid_or_expired'); }
    var e = acceptCheck(g, i); if (e) return e;
    return join(g, i);
  };
  api.invitationDecline = function (token) {
    var g = guardCm(); if (g.error) return g.error;
    var i = tokenInvite(token); if (!i) return fail('invalid_or_expired');
    var e = acceptCheck(g, i); if (e) return e;
    i.status = 'declined'; i.token = null;
    return ok({ business_id: i.business_id });
  };
  api.invitationAcceptMine = function (invitationId) {
    var g = guardCm(); if (g.error) return g.error;
    var i = find(db.invitations, invitationId);
    if (!i || i.status !== 'open' || i.expires_at < now()) return fail('invalid_or_expired');
    var e = acceptCheck(g, i); if (e) return e;
    return join(g, i);
  };
  api.invitationDeclineMine = function (invitationId) {
    var g = guardCm(); if (g.error) return g.error;
    var i = find(db.invitations, invitationId);
    if (!i || i.status !== 'open' || i.expires_at < now()) return fail('invalid_or_expired');
    var e = acceptCheck(g, i); if (e) return e;
    i.status = 'declined'; i.token = null;
    return ok({ business_id: i.business_id });
  };

  /* ==================================================================
     BILLING (contract §11). One Cupd. Treats subscription per café.
       treatsCheckout  stands in for the treats-checkout Edge Function:
                       billing.manage, no live subscription, plan treats,
                       quantity 1, no trial, no promotion codes
       payCheckout     stands in for Stripe Checkout (test cards only)
       settle          stands in for treats-stripe-webhook, a few seconds
                       after payment. Nothing turns on from the return URL.
       treatsPortal    stands in for the Stripe Customer Portal
     ================================================================== */
  function planCfg(code) { return ((window.CUPD_BUSINESS || {}).pricing || {}).plans[code] || null; }
  function treatsPrice() { var p = planCfg('treats'); return p ? p.amount : 1999; }
  function copy(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function iso(ms) { return new Date(ms).toISOString(); }
  function returnUrl(kind, businessId) { return '/business/app/billing/?' + kind + '&business_id=' + encodeURIComponent(businessId); }

  function settleCheckouts() {
    db.checkouts.forEach(function (c) {
      if (c.status === 'open' && c.expires_at < now()) c.status = 'expired';
      if (c.status === 'complete' && !c.applied && c.webhook_at <= now()) {
        db.subs[c.business_id] = { plan_code: 'treats', status: 'active', current_period_end: iso(now() + 30 * 24 * 60 * MIN), cancel_at_period_end: false, mode: 'test', started_at: iso(now()) };
        c.applied = true;
        audit(c.business_id, c.user_id, 'billing.subscription_started', 'Treats started after a verified payment (simulated webhook).');
      }
    });
  }
  api.treatsPlan = function () {
    var p = planCfg('treats') || { amount: 1999 };
    return ok({ plan_code: 'treats', name: 'Cupd. Treats', price_minor: p.amount, currency: p.currency || 'GBP', interval: 'month', per_location: true, vat_inclusive: null });
  };
  /* business_treats_status(business) */
  api.treatsStatus = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId); if (!m) return fail('forbidden');
    settleCheckouts();
    var t = treats(businessId);
    if (!can(m, 'billing.view')) return ok({ state: t.state });
    var open = db.checkouts.filter(function (c) { return c.business_id === businessId && c.status === 'complete' && !c.applied; })[0];
    if ((db.pilot || {})[businessId] && t.state !== 'none') return ok({ state: t.state, source: 'pilot', current_period_end: null, cancel_at_period_end: false, treats_end: null, honour_until: null, confirming: false, card: null });
    /* As t-12: confirming = a completed Checkout no webhook has confirmed yet
       (30 minutes); checkout_pending = an open session started in the last
       70 minutes. Neither means "unpaid": only the webhook knows. */
    var live = t.state === 'active' || t.state === 'past_due';
    var pending = !live && db.checkouts.some(function (c) { return c.business_id === businessId && c.status === 'open' && c.created_at > now() - 70 * MIN && c.expires_at > now(); });
    return ok({ state: t.state, source: t.sub ? 'stripe' : null, current_period_end: t.current_period_end || null, cancel_at_period_end: !!t.cancel_at_period_end, treats_end: t.treats_end || null, honour_until: t.honour_until || null,
      confirming: !live && !!open && open.completed_at > now() - 30 * MIN, checkout_pending: pending, billing_available: true,
      card: t.sub ? (db.cardOnFile || {})[businessId] || 'Visa ending 4242 (test)' : null });
  };
  /* treats-checkout Edge Function */
  api.treatsCheckout = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    var m = membership(g.user, businessId);
    if (!can(m, 'billing.manage')) return fail('forbidden');
    settleCheckouts();
    var st = treats(businessId).state;
    if (st === 'active' || st === 'past_due') return fail('already_subscribed');
    if (db.checkouts.some(function (c) { return c.business_id === businessId && c.status === 'complete' && !c.applied; })) return fail('checkout_confirming');
    var open = db.checkouts.filter(function (c) { return c.business_id === businessId && c.status === 'open' && c.user_id === g.user; })[0];
    if (!open) {
      if (rateHit('checkout:' + g.user, 60 * MIN, 10)) return fail('rate_limited');
      open = { id: 'cs_test_' + hex(24), business_id: businessId, user_id: g.user, status: 'open', created_at: now(), expires_at: now() + 30 * MIN };
      db.checkouts.push(open);
    }
    return ok({ url: '/business/app/billing/checkout/?session=' + open.id });
  };
  api.checkoutSession = function (sessionId) {
    var g = guard(); if (g.error) return g.error;
    settleCheckouts();
    var c = find(db.checkouts, sessionId);
    if (!c || c.user_id !== g.user) return fail('not_found');
    var b = find(db.businesses, c.business_id), l = scopeLocations({ business_id: b.id })[0];
    var plan = api.treatsPlan();
    return ok({ id: c.id, status: c.status, cafe_name: b.name, address: l.address, amount: plan.price_minor, currency: plan.currency, email: user(g.user).email, expires_at: iso(c.expires_at),
      cancel_url: returnUrl('checkout=cancelled', b.id) });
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
    /* Preview tool "webhook delayed": the payment succeeds but no webhook
       arrives until "deliver the webhook" (the first sandbox payment). */
    c.status = 'complete'; c.completed_at = now(); c.webhook_at = db.webhookDelayed ? now() + 3650 * 24 * 60 * MIN : now() + 3500;
    return ok({ redirect: returnUrl('checkout=success', c.business_id) });
  };
  /* treats-portal Edge Function */
  api.treatsPortal = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    if (!can(membership(g.user, businessId), 'billing.manage')) return fail('forbidden');
    return ok({ url: '/business/app/billing/portal/?business_id=' + encodeURIComponent(businessId) });
  };
  /* What the Stripe Customer Portal does, simulated: cancel at period end, resume, update the card. */
  api.portalSetCancel = function (businessId, cancel) {
    var g = guard(); if (g.error) return g.error;
    if (!can(membership(g.user, businessId), 'billing.manage')) return fail('forbidden');
    var s = db.subs[businessId], st = treats(businessId).state;
    if (!s || (st !== 'active' && st !== 'past_due')) return fail('not_found');
    s.cancel_at_period_end = !!cancel;
    audit(businessId, g.user, 'billing.subscription', (cancel ? 'Treats set to end on ' : 'Treats kept beyond ') + new Date(s.current_period_end).toLocaleDateString('en-GB') + ' (simulated portal).');
    return ok();
  };
  api.portalUpdateCard = function (businessId) {
    var g = guard(); if (g.error) return g.error;
    if (!can(membership(g.user, businessId), 'billing.manage')) return fail('forbidden');
    db.cardOnFile = db.cardOnFile || {}; db.cardOnFile[businessId] = 'Mastercard ending 4444 (test)';
    var s = db.subs[businessId];
    if (s && s.status === 'past_due') { s.status = 'active'; s.current_period_end = iso(now() + 30 * 24 * 60 * MIN); }
    return ok();
  };

  /* ==================================================================
     CAFÉ PROFILE (contract §7): saved changes publish immediately and
     every save writes a revision. MEDIA (§8): begin → upload → finish.
     ================================================================== */
  var DIETARY = ['oat_milk', 'soy_milk', 'almond_milk', 'coconut_milk', 'lactose_free_milk', 'decaf', 'vegan_food', 'vegetarian_food', 'gluten_free_food', 'dairy_free_food'];
  var AMENITIES = ['wifi', 'power_sockets', 'outdoor_seating', 'dog_friendly', 'step_free_access', 'accessible_toilet', 'baby_changing', 'laptop_friendly', 'takeaway_only', 'reusable_cup_discount'];
  var FIELDS = ['description', 'story', 'website_url', 'socials', 'contact_email', 'contact_phone', 'coffee', 'dietary_options', 'amenities', 'opening_hours'];
  function profileOf(cafeId) {
    if (!db.profiles[cafeId]) db.profiles[cafeId] = Seed.blankProfile();
    return db.profiles[cafeId];
  }
  function cafeAccess(g, cafeId, perm) {
    var l = locOfCafe(cafeId); if (!l) return { error: fail('not_found') };
    var m = membership(g.user, l.business_id);
    if (!can(m, perm)) return { error: fail('forbidden') };
    return { l: l, m: m };
  }
  var HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  var HANDLE = /^[A-Za-z0-9._]{1,30}$/;
  var HTTPS = /^https:\/\/[^\s/$.?#][^\s]*$/i;
  function str(v, max, code) {
    if (v === null || v === undefined || v === '') return { v: null };
    if (typeof v !== 'string') return { e: code };
    v = v.trim(); if (!v) return { v: null };
    return v.length > max ? { e: code } : { v: v };
  }
  /* Server-side rules (§7). Returns { value } or { error: 'invalid_<field>' }. */
  function validate(key, v) {
    var r;
    switch (key) {
      case 'description': r = str(v, 600, 'invalid_description'); break;
      case 'story': r = str(v, 2000, 'invalid_story'); break;
      case 'website_url': r = str(v, 200, 'invalid_website_url'); if (r.v && !HTTPS.test(r.v)) r = { e: 'invalid_website_url' }; break;
      case 'contact_email': r = str(v, 254, 'invalid_contact_email'); if (r.v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.v)) r = { e: 'invalid_contact_email' }; break;
      case 'contact_phone': r = str(v, 20, 'invalid_contact_phone'); if (r.v && !/^(\+44\s?|0)[0-9 ]{9,13}$/.test(r.v)) r = { e: 'invalid_contact_phone' }; break;
      case 'socials':
        if (v == null) { r = { v: null }; break; }
        var out = {}, any = false;
        ['instagram', 'tiktok', 'facebook', 'x'].forEach(function (k) {
          var h = v[k] == null ? '' : String(v[k]).trim().replace(/^@/, '');
          if (!h) { out[k] = null; return; }
          if (!HANDLE.test(h)) r = { e: 'invalid_socials' };
          out[k] = h; any = true;
        });
        if (!r) r = { v: any ? out : null };
        break;
      case 'dietary_options':
      case 'amenities':
        var list = key === 'amenities' ? AMENITIES : DIETARY;
        if (v == null) { r = { v: null }; break; }
        if (!Array.isArray(v) || v.some(function (x) { return list.indexOf(x) === -1; })) { r = { e: 'invalid_' + key }; break; }
        r = { v: v.length ? list.filter(function (x) { return v.indexOf(x) !== -1; }) : null };
        break;
      case 'coffee':
        if (v == null) { r = { v: null }; break; }
        var ro = Array.isArray(v.roasters) ? v.roasters : [], be = Array.isArray(v.beans) ? v.beans : [];
        if (ro.length > 5 || be.length > 10) { r = { e: 'invalid_coffee' }; break; }
        var bad = false;
        var roasters = ro.map(function (x) {
          var n = str(x && x.name, 60, 'x'), u = str(x && x.website_url, 200, 'x');
          if (n.e || !n.v || u.e || (u.v && !HTTPS.test(u.v))) bad = true;
          return { name: n.v, website_url: u.v || null };
        });
        var beans = be.map(function (x) {
          var n = str(x && x.name, 80, 'x'), rr = str(x && x.roaster, 60, 'x'), o = str(x && x.origin, 60, 'x'), no = str(x && x.notes, 140, 'x');
          if (n.e || !n.v || rr.e || o.e || no.e) bad = true;
          return { name: n.v, roaster: rr.v, origin: o.v, notes: no.v };
        });
        r = bad ? { e: 'invalid_coffee' } : { v: roasters.length || beans.length ? { roasters: roasters, beans: beans } : null };
        break;
      case 'opening_hours':
        if (v == null) { r = { v: null }; break; }
        var wk = Array.isArray(v.weekly) ? v.weekly : null;
        var notes = str(v.notes, 140, 'invalid_opening_hours');
        if (!wk || wk.length > 21 || notes.e || wk.some(function (x) { return !x || !(x.day >= 1 && x.day <= 7 && x.day === Math.floor(x.day)) || !HHMM.test(x.opens) || !HHMM.test(x.closes) || x.opens === x.closes; })) { r = { e: 'invalid_opening_hours' }; break; }
        r = { v: wk.length || notes.v ? { weekly: wk.map(function (x) { return { day: x.day, opens: x.opens, closes: x.closes }; }).sort(function (a, b) { return a.day - b.day || (a.opens < b.opens ? -1 : 1); }), notes: notes.v } : null };
        break;
      default: r = { e: 'invalid_field' };
    }
    return r.e ? { error: r.e } : { value: r.v };
  }
  function mediaJson(x, forEditor) {
    var o = { media_id: x.id, kind: x.kind, url: x.url, width: x.width, height: x.height, caption: x.caption, sort: x.sort, mime: x.mime, bytes: x.bytes };
    if (forEditor) { o.content_status = x.hidden_reason ? 'hidden' : 'visible'; o.hidden_reason = x.hidden_reason || null; }
    return o;
  }
  function liveMedia(cafeId) { return db.media.filter(function (x) { return x.cafe_id === cafeId && x.status === 'ready'; }).sort(function (a, b) { return a.sort - b.sort; }); }

  /* cafe_profile_get(cafe) */
  api.profileGet = function (cafeId) {
    var g = guardCm(); if (g.error) return g.error;
    var a = cafeAccess(g, cafeId, 'profile.edit'); if (a.error) return a.error;
    var p = profileOf(cafeId), d = find(db.directory, cafeId) || {};
    var status = {}; FIELDS.forEach(function (k) { status[k] = p.hidden[k] ? { content_status: 'hidden', reason: p.hidden[k] } : { content_status: 'visible' }; });
    return ok({ cafe_id: cafeId, cafe_name: find(db.businesses, a.l.business_id).name, cafe_address: a.l.address, version: p.version, fields: copy(p.fields), content_status: status,
      media: liveMedia(cafeId).map(function (x) { return mediaJson(x, true); }),
      stats: { rating: d.rating || null, cupds: d.cupds || null, people: d.people || null }, can_media: can(a.m, 'media.manage') });
  };
  /* cafe_profile_save(cafe, fields, expected_version) */
  api.profileSave = function (cafeId, fields, expected) {
    var g = guardCm(); if (g.error) return g.error;
    var a = cafeAccess(g, cafeId, 'profile.edit'); if (a.error) return a.error;
    var p = profileOf(cafeId);
    if (expected !== p.version) return fail('version_conflict', { version: p.version });
    var next = copy(p.fields), changed = [];
    for (var k in fields || {}) {
      if (FIELDS.indexOf(k) === -1) return fail('invalid_field');
      var r = validate(k, fields[k]); if (r.error) return fail(r.error);
      if (JSON.stringify(next[k]) !== JSON.stringify(r.value)) { next[k] = r.value; changed.push(k); }
    }
    if (rateHit('profile:' + cafeId, 60 * MIN, 120)) return fail('rate_limited');
    if (!changed.length) return ok({ version: p.version, changed_fields: [] });
    p.fields = next; p.version++;
    db.revisions.unshift({ id: uid('rev'), cafe_id: cafeId, changed_fields: changed, actor: g.user, created_at: now() });
    audit(a.l.business_id, g.user, 'profile.saved', 'Updated ' + changed.join(', ') + '.');
    return ok({ version: p.version, changed_fields: changed });
  };
  /* cafe_profile_history(cafe, limit, before) */
  api.profileHistory = function (cafeId, limit) {
    var g = guardCm(); if (g.error) return g.error;
    var a = cafeAccess(g, cafeId, 'profile.history'); if (a.error) return a.error;
    return ok({ revisions: db.revisions.filter(function (r) { return r.cafe_id === cafeId; }).slice(0, Math.min(limit || 50, 50)).map(function (r) {
      var u = user(r.actor); return { revision_id: r.id, changed_fields: r.changed_fields.slice(), actor_username: u ? u.username : 'cupd', created_at: iso(r.created_at) };
    }) });
  };

  var MEDIA_KINDS = ['cover', 'logo', 'gallery', 'menu_image', 'menu_pdf'];
  var IMG = ['image/jpeg', 'image/png', 'image/webp'];
  api.mediaBegin = function (cafeId, kind, mime, bytes) {
    var g = guardCm(); if (g.error) return g.error;
    var a = cafeAccess(g, cafeId, 'media.manage'); if (a.error) return a.error;
    if (MEDIA_KINDS.indexOf(kind) === -1) return fail('invalid_kind');
    var pdf = kind === 'menu_pdf';
    if (pdf ? mime !== 'application/pdf' : IMG.indexOf(mime) === -1) return fail('invalid_mime');
    if (!(bytes > 0) || bytes > (pdf ? 10 : 5) * 1024 * 1024) return fail('too_large');
    var live = liveMedia(cafeId);
    if (kind === 'gallery' && live.filter(function (x) { return x.kind === 'gallery'; }).length >= 24) return fail('quota_reached');
    if ((kind === 'menu_image' || pdf) && live.filter(function (x) { return x.kind === 'menu_image' || x.kind === 'menu_pdf'; }).length >= 10) return fail('quota_reached');
    if (rateHit('upload:' + cafeId, 24 * 60 * MIN, 60)) return fail('rate_limited');
    var id = uid('md'), path = cafeId + '/' + id + (pdf ? '.pdf' : '.' + mime.split('/')[1]);
    db.media.push({ id: id, cafe_id: cafeId, kind: kind, url: null, path: path, mime: mime, bytes: bytes, width: null, height: null, caption: null, sort: 0, status: 'reserved', reserved_by: g.user, reserved_at: now(), hidden_reason: null, created_at: now() });
    return ok({ media_id: id, path: path });
  };
  /* Stands in for supabase.storage.from('cafe-media').upload(path, file). */
  api.mediaUpload = function (path, dataUrl, name) {
    var g = guardCm(); if (g.error) return g.error;
    var x = db.media.filter(function (m) { return m.path === path; })[0];
    if (!x || x.status !== 'reserved' || x.reserved_by !== g.user || x.reserved_at < now() - 30 * MIN) return fail('upload_not_allowed');
    x.url = x.mime === 'application/pdf' ? null : dataUrl; x.file_name = name || null; x.status = 'uploaded';
    return ok();
  };
  api.mediaFinish = function (mediaId, w, h) {
    var g = guardCm(); if (g.error) return g.error;
    var x = find(db.media, mediaId); if (!x || x.status !== 'uploaded') return fail('not_found');
    var a = cafeAccess(g, x.cafe_id, 'media.manage'); if (a.error) return a.error;
    x.width = w || null; x.height = h || null; x.status = 'ready';
    var same = liveMedia(x.cafe_id).filter(function (y) { return y.kind === x.kind && y.id !== x.id; });
    if (x.kind === 'cover' || x.kind === 'logo') same.forEach(function (y) { y.status = 'removed'; });   // one cover, one logo
    else x.sort = same.length + 1;
    audit(a.l.business_id, g.user, 'media.added', 'Added a ' + x.kind.replace('_', ' ') + '.');
    return ok();
  };
  api.mediaUpdate = function (mediaId, caption, sort) {
    var g = guardCm(); if (g.error) return g.error;
    var x = find(db.media, mediaId); if (!x || x.status !== 'ready') return fail('not_found');
    var a = cafeAccess(g, x.cafe_id, 'media.manage'); if (a.error) return a.error;
    if (caption != null && String(caption).length > 140) return fail('invalid_caption');
    if (caption !== undefined) x.caption = caption ? String(caption).trim() : null;
    if (typeof sort === 'number') x.sort = sort;
    return ok();
  };
  api.mediaRemove = function (mediaId) {
    var g = guardCm(); if (g.error) return g.error;
    var x = find(db.media, mediaId); if (!x || (x.status !== 'ready' && x.status !== 'removed')) return fail('not_found');
    var a = cafeAccess(g, x.cafe_id, 'media.manage'); if (a.error) return a.error;
    if (x.status === 'removed') return ok();                       // v2.5.1: already removed (e.g. a replaced cover) is fine
    x.status = 'removed'; x.url = x.sample ? x.url : null;          // the server deletes the stored file
    audit(a.l.business_id, g.user, 'media.removed', 'Removed a ' + x.kind.replace('_', ' ') + '.');
    return ok();
  };

  /* get_cafe_public_profile(cafe): what signed-in app users see (§9). */
  /* get_cafe_public_profile §9 (v2.3.0). Only the café's name and address,
     published visible non-empty fields, visible media, community aggregates
     (public accounts only; 1–4 → null; no average under 5 ratings),
     treats.enabled, verified and viewer_can_manage. Never team, claims,
     evidence, billing, audit, hidden content or customer data. */
  api.cafePublicProfile = function (cafeId) {
    var u = currentUserId(); if (!u) return fail('not_signed_in');
    var d = find(db.directory, cafeId); if (!d) return fail('not_found');
    var l = locOfCafe(cafeId), p = l ? profileOf(cafeId) : null;
    var fields = {};
    if (p) FIELDS.forEach(function (k) { var v = p.fields[k]; if (!p.hidden[k] && v != null && v !== '' && !(Array.isArray(v) && !v.length)) fields[k] = copy(v); });
    var sup = function (n) { return n == null || (n >= 1 && n <= 4) ? null : n; };
    var ratingCount = d.cupds == null ? null : Math.round(d.cupds * 0.9);
    var community = { cupds: sup(d.cupds), people: sup(d.people), rating_count: sup(ratingCount), average_rating: ratingCount != null && ratingCount >= 5 ? d.rating : null };
    var m = l && membership(u, l.business_id);
    return ok({ cafe_name: d.name, cafe_address: d.address, claimed: !!d.claimed, verified: !!l, fields: fields,
      media: l ? liveMedia(cafeId).filter(function (x) { return !x.hidden_reason; }).map(function (x) { return mediaJson(x, false); }) : [],
      community: community, treats: { enabled: !!l && canRedeemState(l.id) },
      viewer_can_manage: !!m && can(m, 'profile.edit'),
      // the pages' shape, built the same way the adapter builds it
      stats: { rating: community.average_rating, rating_count: community.rating_count, cupds: community.cupds, people: community.people } });
  };

  /* cafe_insights(cafe, from, to) §9a: aggregates only, small counts null. */
  api.cafeInsights = function (cafeId, from, to) {
    var g = guardCm(); if (g.error) return g.error;
    var a = cafeAccess(g, cafeId, 'insights.view'); if (a.error) return a.error;
    var t = to ? new Date(to).getTime() : now(), f = from ? new Date(from).getTime() : t - 27 * 24 * 60 * MIN;
    if (!(f <= t) || t - f > 366 * 24 * 60 * MIN) return fail('invalid_range');
    return ok(copy(Seed.insights(cafeId, now(), f, t)));
  };

  /* ==================================================================
     CLAIMS (contract §6). Signed in first; approval is server-only.
     ================================================================== */
  api.cafeSearch = function (q) {
    var g = guardCm(); if (g.error) return g.error;
    q = String(q || '').trim().toLowerCase();
    if (q.length > 60) return fail('invalid_search');
    if (rateHit('search:' + g.user, 10 * MIN, 30)) return fail('rate_limited');
    if (q.length < 2) return ok({ cafes: [] });
    return ok({ cafes: db.directory.filter(function (c) { return (c.name + ' ' + c.address).toLowerCase().indexOf(q) !== -1; }).slice(0, 20).map(function (c) {
      return { cafe_id: c.id, name: c.name, address: c.address, claimed: !!c.claimed };
    }) });
  };
  /* Sign-up. With the real backend Supabase emails a confirmation link to
     /cafes/confirm/; until it's opened there's no session. */
  /* is_username_available §2: signed-out callers may use it. */
  var RESERVED = ['admin', 'administrator', 'cupd', 'cupd.co.uk', 'support', 'help', 'root', 'staff', 'moderator', 'owner', 'treats', 'business', 'official'];
  function usernameFree(u) { return !RESERVED.some(function (r) { return u === r || u.indexOf('cupd') === 0; }) && !db.users.some(function (x) { return x.username === u; }); }
  api.isUsernameAvailable = function (username) {
    var u = String(username || '').trim().toLowerCase();
    if (rateHit('username:' + (currentUserId() || 'anon'), 10 * MIN, 60)) return fail('rate_limited');
    return ok({ available: USERNAME_RE.test(u) && usernameFree(u) });
  };
  var USERNAME_RE = /^[a-z0-9._]{3,20}$/;
  /* Sign-up §2. A username is optional; if sent it must be valid, unique and
     unreserved or the whole sign-up fails. Without one: user_<8 characters>. */
  api.signUp = function (name, email, password, username) {
    email = String(email || '').trim().toLowerCase();
    name = String(name || '').trim();
    var un = String(username || '').trim().toLowerCase();
    if (name.length < 2) return fail('invalid_name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('invalid_email');
    if (String(password || '').length < 8) return fail('weak_password');
    if (un && !USERNAME_RE.test(un)) return fail('invalid_username');
    if (un && !usernameFree(un)) return fail('username_taken');
    if (db.users.some(function (u) { return u.email === email; })) return fail('email_in_use');
    if (!un) un = 'user_' + fnv(email + now()).toString(36).padStart(8, '0').slice(0, 8);
    var u = { id: uid('u'), email: email, name: name, username: un, email_confirmed: false };
    db.users.push(u); db.testAccounts.push(u.id);
    db.passwords = db.passwords || {}; db.passwords[u.id] = password;
    return ok({ confirmation_sent: true, email: email });
  };
  api.requestPasswordReset = function (email) {
    if (rateHit('reset:' + String(email).toLowerCase(), 60 * MIN, 5)) return fail('rate_limited');
    return ok();                                         // same answer whether or not the account exists
  };
  api.updatePassword = function (password) {
    var u = currentUserId(); if (!u) return fail('not_signed_in');
    if (String(password || '').length < 8) return fail('weak_password');
    db.passwords = db.passwords || {}; db.passwords[u] = password;
    return ok();
  };
  /* auth.updateUser({ email }): nothing changes until the new address is
     verified (dev.emailChangeLink stands in for Supabase's email). */
  api.changeEmail = function (email) {
    var u = currentUserId(); if (!u) return fail('not_signed_in');
    email = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return fail('invalid_email');
    if (rateHit('email-change:' + u, 60 * MIN, 5)) return fail('rate_limited');
    if (db.users.some(function (x) { return x.email === email && x.id !== u; })) return fail('email_in_use');
    var me = user(u); me.pending_email = email; me.pending_confirms = { current: false, new: false };   // Supabase "Secure email change"
    return ok({ email: email, both: true });
  };
  api.submitClaim = function (cafeId, businessName, businessEmail, note) {
    var g = guardCm(); if (g.error) return g.error;
    var c = find(db.directory, cafeId); if (!c) return fail('not_found');
    var name = String(businessName || '').trim(), em = String(businessEmail || '').trim().toLowerCase();
    if (name.length < 2 || name.length > 120) return fail('invalid_business_name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 254) return fail('invalid_business_email');
    if (String(note || '').length > 1000) return fail('note_too_long');
    if (c.claimed) return fail('cafe_already_claimed');
    var mine = db.claims.filter(function (x) { return x.user_id === g.user && x.cafe_id === c.id; })[0];
    if (mine && mine.status === 'approved') return fail('claim_already_approved');
    if (mine && mine.status === 'pending' && mine.review_state !== 'needs_info') return fail('claim_already_pending');
    if (rateHit('claim:' + g.user, 24 * 60 * MIN, 5)) return fail('claim_rate_limited');
    if (mine) {                                      // resubmitting a rejected claim, or answering a request for more information
      mine.business_name = name; mine.business_email = em; mine.note = String(note || '').trim(); mine.status = 'pending'; mine.review_state = null; mine.review_message = null; mine.created_at = now();
    } else {
      mine = { id: uid('claim'), user_id: g.user, cafe_id: c.id, cafe_name: c.name, cafe_address: c.address, business_name: name, business_email: em, note: String(note || '').trim(),
        status: 'pending', review_state: null, review_message: null, source: 'web', created_at: now() };
      db.claims.push(mine);
    }
    outbox(mine, 'received');
    return ok({ status: 'pending', review_state: null, claim_id: mine.id });
  };

  /* ------------------------------------------------------------------
     CLAIM EVIDENCE §6 (v2.3.0). Private bucket claim-evidence: there is
     no read policy, so nobody but the reviewer can open a file, the
     claimant included. The fixtures never keep file contents, only the
     metadata the claimant may see. Deleted 90 days after the decision.
     ------------------------------------------------------------------ */
  var EVIDENCE_MIME = ['application/pdf', 'image/jpeg', 'image/png'], EVIDENCE_MAX = 10 * 1024 * 1024, EVIDENCE_LIMIT = 5;
  function ownClaim(g, claimId) {
    var c = find(db.claims, claimId);
    if (!c || c.user_id !== g.user) return { error: fail('not_found') };   // someone else's claim looks like no claim
    return { c: c };
  }
  function claimOpen(c) { return c.status === 'pending'; }   // pending, including needs_info
  api.claimEvidenceBegin = function (claimId, mime, bytes, fileName) {
    var g = guardCm(); if (g.error) return g.error;
    var x = ownClaim(g, claimId); if (x.error) return x.error;
    if (!claimOpen(x.c)) return fail('claim_not_open');
    if (EVIDENCE_MIME.indexOf(mime) === -1) return fail('invalid_mime');
    if (!(bytes > 0) || bytes > EVIDENCE_MAX) return fail('too_large');
    db.evidence = db.evidence || [];
    if (db.evidence.filter(function (e) { return e.claim_id === claimId && e.status !== 'abandoned'; }).length >= EVIDENCE_LIMIT) return fail('evidence_limit');
    if (rateHit('evidence:' + g.user, 24 * 60 * MIN, 30)) return fail('rate_limited');
    var e = { id: uid('ev'), claim_id: claimId, user_id: g.user, mime: mime, bytes: bytes, file_name: String(fileName || 'file').replace(/[^\w .()-]/g, '_').slice(0, 120),
      path: claimId + '/' + uid('obj'), status: 'reserved', reserved_at: now(), uploaded: null, uploaded_at: null };
    db.evidence.push(e);
    return ok({ evidence_id: e.id, path: e.path });
  };
  /* Storage: only the path reserved by this user in the last 30 minutes. Upload only. */
  api.claimEvidenceUpload = function (path, file) {
    var u = currentUserId(); if (!u) return fail('not_signed_in');
    var e = (db.evidence || []).filter(function (x) { return x.path === path; })[0];
    if (!e || e.user_id !== u || e.status !== 'reserved' || now() - e.reserved_at > 30 * MIN) return fail('upload_failed');
    e.uploaded = { mime: file && file.type, bytes: file && file.size };
    return ok();
  };
  api.claimEvidenceFinish = function (evidenceId) {
    var g = guardCm(); if (g.error) return g.error;
    var e = find(db.evidence || [], evidenceId);
    if (!e || e.user_id !== g.user) return fail('not_found');
    if (e.status !== 'reserved' || !e.uploaded) return fail('upload_failed');
    if (e.uploaded.mime !== e.mime || e.uploaded.bytes !== e.bytes) { e.status = 'abandoned'; return fail('upload_failed'); }   // the server checks the real object
    e.status = 'stored'; e.uploaded_at = now();
    return ok();
  };
  api.claimEvidenceList = function (claimId) {
    var g = guardCm(); if (g.error) return g.error;
    var x = ownClaim(g, claimId); if (x.error) return x.error;
    return ok({ files: (db.evidence || []).filter(function (e) { return e.claim_id === claimId && e.status === 'stored'; }).map(function (e) {
      return { evidence_id: e.id, file_name: e.file_name, mime: e.mime, bytes: e.bytes, uploaded_at: iso(e.uploaded_at) };   // never a path or URL
    }) });
  };
  /* What admin_approve_cafe_claim and the backfill create, in one step:
     the café's business, its location and the owner membership. */
  function createCafeBusiness(c, why) {
    var l0 = locOfCafe(c.cafe_id); if (l0) return l0.business_id;
    var bid = 'b-' + c.cafe_id, lid = 'l-' + c.cafe_id;
    db.businesses.push({ id: bid, name: c.cafe_name, status: 'active', is_test: true, created_at: now() });
    db.locations.push({ id: lid, business_id: bid, cafe_id: c.cafe_id, name: c.cafe_name, address: c.cafe_address, join_code: 'NEW' + String(fnv(bid) % 100000).padStart(5, '0'), status: 'active' });
    db.members.push({ id: uid('m'), business_id: bid, user_id: c.user_id, role: 'owner', status: 'active', created_at: now() });
    db.profiles[c.cafe_id] = Seed.blankProfile();
    audit(bid, null, 'business.created', why);
    return bid;
  }
  /* email_outbox §6: queued, never sent from the fixtures. */
  function outbox(c, event) {
    db.outbox = db.outbox || [];
    var key = c.id + ':' + event + ':' + (c.created_at || 0);
    if (db.outbox.some(function (o) { return o.key === key; })) return;   // idempotent per claim and event
    db.outbox.push({ key: key, claim_id: c.id, event: event, to: user(c.user_id).email, queued_at: now(), sent: false });
  }
  /* get_my_cafe_claims() */
  api.myClaims = function () {
    var g = guardCm(); if (g.error) return g.error;
    return ok({ claims: db.claims.filter(function (c) { return c.user_id === g.user; }).sort(function (a, b) { return b.created_at - a.created_at; }).map(function (c) {
      var l = locOfCafe(c.cafe_id);
      return { claim_id: c.id, cafe_id: c.cafe_id, cafe_name: c.cafe_name, cafe_address: c.cafe_address, status: c.status, review_state: c.review_state, review_message: c.review_message,
        created_at: iso(c.created_at), business_id: c.status === 'approved' && l ? l.business_id : null };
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
    if (!can(m, 'loyalty.configure')) return fail('forbidden');
    return ok({ join_code: l.join_code, cafe_name: l.name, business_name: find(db.businesses, l.business_id).name });
  };

  /* loyalty_issue_practice_code / loyalty_reset_practice_card */
  api.issuePracticeCode = function (locationId) {
    var g = guard(); if (g.error) return g.error;
    var l = loc(locationId); if (!l) return fail('not_found');
    var m = membership(g.user, l.business_id);
    if (!m || !can(m, 'loyalty.scan') || !inScope(m, locationId)) return fail('forbidden');
    var c = practiceCustomer(g.user);
    var t = issueToken(c.id, { business_id: l.business_id });
    return ok({ token_id: t.id, code: t.code, manual_code: t.manual.slice(0, 4) + ' ' + t.manual.slice(4), expires_at: new Date(t.expires_at).toISOString(), practice: true });
  };
  api.resetPracticeCard = function (locationId, key) {
    var g = guard(); if (g.error) return g.error;
    return idem(key, function () {
      var l = loc(locationId); if (!l) return fail('not_found');
      var m = membership(g.user, l.business_id);
      if (!m || !can(m, 'loyalty.scan') || !inScope(m, locationId)) return fail('forbidden');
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
    if (!m || !can(m, 'loyalty.configure') || !inScope(m, locationId)) return fail('forbidden');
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
    setCafeManagementFlag: function (v) { db.cmFlag = v; return push(); },
    expireTokens: function () { db.tokens.forEach(function (t) { t.expires_at = Math.min(t.expires_at, now() - 1000); }); return push(); },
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
    /* t-14 / t-16 stand-ins for the customer's Cupd. app. */
    universalCode: function (customerId) { var v = universalOf(customerId); return push().then(function () { return 'CUPD:U1:' + v; }); },
    setAskToJoin: function (on) { db.askToJoin = on !== false; return push(); },
    pendingPrompts: function () {
      return (db.prompts || []).map(settlePrompt).filter(function (p) { return p.status === 'pending'; }).map(function (p) {
        var r = p.reward_id && find(db.rewards, p.reward_id);
        return { id: p.id, kind: p.kind, customer: customer(p.customer_id).display_name, business: find(db.businesses, p.business_id).name, reward_name: r ? r.name : null, expires_at: p.expires_at };
      });
    },
    respondPrompt: function (promptId, accept) {
      var p = find(db.prompts || [], promptId); if (!p) return Promise.resolve(fail('not_found'));
      settlePrompt(p);
      if (p.status !== 'pending') return Promise.resolve(fail('already_answered'));
      p.responded_at = now();
      if (!accept) { p.status = 'declined'; return push().then(function () { return ok({ status: 'declined' }); }); }
      var l = loc(p.location_id), c = customer(p.customer_id);
      if (p.kind === 'join') {
        var card = cardFor(p.business_id, c.id);
        if (!card) { card = { id: 'card-' + (db.nextCard++), business_id: p.business_id, customer_id: c.id, practice: false, balance: 0, lifetime_stamps: 0, lifetime_redemptions: 0, created_at: now(), last_visit: 0 }; db.cards.push(card); }
        p.status = 'accepted'; p.card_id = card.id; p.session_id = universalSession(l, card, c, p.staff_user_id, 'universal').id;
        return push().then(function () { return ok({ status: 'accepted' }); });
      }
      var r = find(db.rewards, p.reward_id), cd = find(db.cards, p.card_id);
      if (!r || r.status !== 'active' || cd.balance < r.stamps_cost) { p.status = 'failed'; p.fail_code = !r || r.status !== 'active' ? 'reward_not_found' : 'insufficient_stamps'; return push().then(function () { return ok({ status: 'failed' }); }); }
      cd.balance -= r.stamps_cost; cd.lifetime_redemptions++;
      var e = { id: db.nextEntry++, business_id: p.business_id, location_id: p.location_id, card_id: cd.id, customer_id: c.id, type: 'redeem', stamp_delta: -r.stamps_cost, reward_name: r.name,
        staff_user_id: p.staff_user_id, created_at: now(), balance_after: cd.balance, source: 'universal', via: 'customer_approval', practice: false };
      db.ledger.push(e);
      p.status = 'accepted'; p.entry_id = e.id;
      return push().then(function () { return ok({ status: 'accepted' }); });
    },
    flag: function () { return db.flag; },
    failNext: function (kind) { failNext = kind; },
    takeFail: function () { var f = failNext; failNext = null; return f; },
    /* Treats lifecycle, simulated (what Stripe and the server would do over time). */
    endTreats: function (businessId) {          // Treats has ended: start the 30-day redemption-only period now
      var s = db.subs[businessId]; if (!s) return push();
      s.status = 'canceled'; s.cancel_at_period_end = false; s.ended_at = now() - (s.was_past_due ? GRACE_PAST_DUE : GRACE) - MIN;
      return push();
    },
    pauseTreats: function (businessId) {        // the redemption-only period is over
      var s = db.subs[businessId]; if (!s) return push();
      s.status = 'canceled'; s.cancel_at_period_end = false; s.ended_at = now() - GRACE_PAST_DUE - HONOUR - MIN; s.was_past_due = false;
      return push();
    },
    restoreTreats: function (businessId) {
      var s = db.subs[businessId]; if (!s) return push();
      s.status = 'active'; s.cancel_at_period_end = false; s.ended_at = null; s.was_past_due = false; s.current_period_end = iso(now() + 30 * 24 * 60 * MIN);
      return push();
    },
    delayWebhooks: function (on) { db.webhookDelayed = on !== false; return push(); },
    deliverWebhook: function (businessId) {
      db.checkouts.forEach(function (c) { if (c.business_id === businessId && c.status === 'complete' && !c.applied) c.webhook_at = now(); });
      db.webhookDelayed = false;
      settleCheckouts();
      return push();
    },
    webhookDelayed: function () { return !!db.webhookDelayed; },
    /* A private-pilot entitlement (treats_entitlements.source 'pilot'): no Stripe subscription. */
    setPilot: function (businessId, on) { db.pilot = db.pilot || {}; db.pilot[businessId] = on !== false; return push(); },
    setPastDue: function (businessId) {
      var s = db.subs[businessId]; if (!s) return push();
      s.status = 'past_due'; s.was_past_due = true;
      return push();
    },
    /* Claims are approved by Cupd. staff on the server. This stands in for that review. */
    approveClaim: function (claimId) {
      var c = find(db.claims, claimId); if (!c) return Promise.resolve(fail('not_found'));
      if (c.status === 'approved' && locOfCafe(c.cafe_id)) return Promise.resolve(ok());   // approving twice changes nothing
      c.status = 'approved'; c.review_state = null; c.review_message = null; c.reviewed_at = now();
      var d = find(db.directory, c.cafe_id); if (d) { d.claimed = true; d.owner_user_id = c.user_id; }
      outbox(c, 'approved');
      createCafeBusiness(c, 'Cupd. approved the claim for ' + c.cafe_name + '. Management access granted (simulated).');
      return push().then(function () { return ok(); });
    },
    /* admin_backfill_claim_owners(claim_ids, dry_run) §6: only clean cases
       (A_ready: one approved claim, by the café's current owner, no business
       yet) get a business and an owner membership. Everything else goes to
       manual review and is never migrated automatically. cafes and
       cafe_claims are not touched. */
    backfill: function (claimIds, dryRun) {
      var report = { dry_run: !!dryRun, ready: [], manual_review: [], already_done: [] };
      db.claims.filter(function (c) { return c.status === 'approved' && (!claimIds || claimIds.indexOf(c.id) !== -1); }).forEach(function (c) {
        if (locOfCafe(c.cafe_id)) return report.already_done.push(c.id);
        var d = find(db.directory, c.cafe_id) || {};
        var approved = db.claims.filter(function (x) { return x.cafe_id === c.cafe_id && x.status === 'approved'; });
        if (approved.length === 1 && d.owner_user_id === c.user_id) report.ready.push(c.id);
        else report.manual_review.push({ claim_id: c.id, reason: approved.length > 1 ? 'several approved claims' : 'owner does not match' });
      });
      if (dryRun) return Promise.resolve(ok(report));
      var batch = { id: uid('bf'), created_at: now(), claims: report.ready.slice(), created: [] };
      report.ready.forEach(function (id) {
        var c = find(db.claims, id);
        batch.created.push(createCafeBusiness(c, 'Moved over from an approved app claim. No new claim needed.'));
      });
      db.backfills = db.backfills || []; db.backfills.push(batch);
      report.batch_id = batch.id;
      return push().then(function () { return ok(report); });
    },
    /* admin_undo_backfill(batch_id): refuses if anything was created since. */
    undoBackfill: function (batchId) {
      var b = find(db.backfills || [], batchId); if (!b) return Promise.resolve(fail('not_found'));
      var touched = b.created.some(function (bid) {
        var l = db.locations.filter(function (x) { return x.business_id === bid; })[0];
        return db.members.filter(function (m) { return m.business_id === bid; }).length > 1 || db.invitations.some(function (i) { return i.business_id === bid; }) ||
          (l && profileOf(l.cafe_id).version > 1);
      });
      if (touched) return Promise.resolve(fail('backfill_in_use'));
      b.created.forEach(function (bid) {
        var l = db.locations.filter(function (x) { return x.business_id === bid; })[0];
        db.members = db.members.filter(function (m) { return m.business_id !== bid; });
        db.locations = db.locations.filter(function (x) { return x.business_id !== bid; });
        db.businesses = db.businesses.filter(function (x) { return x.id !== bid; });
        if (l) delete db.profiles[l.cafe_id];
      });
      db.backfills = db.backfills.filter(function (x) { return x.id !== batchId; });
      return push().then(function () { return ok(); });
    },
    /* The retention job: evidence is deleted 90 days after the decision. */
    purgeEvidence: function (atTime) {
      var t = atTime || now(), before = (db.evidence || []).length;
      db.evidence = (db.evidence || []).filter(function (e) {
        var c = find(db.claims, e.claim_id);
        var decided = c && (c.status === 'approved' || c.status === 'rejected') ? c.reviewed_at : null;
        return !(decided && t - decided >= 90 * 24 * 60 * MIN);
      });
      return push().then(function () { return ok({ deleted: before - db.evidence.length }); });
    },
    /* Reviewer-side view (service role). Metadata only, never contents. */
    evidence: function () { return (db.evidence || []).map(function (e) { return { id: e.id, claim_id: e.claim_id, status: e.status, mime: e.mime, bytes: e.bytes }; }); },
    outbox: function () { return (db.outbox || []).slice(); },
    expireInvitation: function (invitationId) { var i = find(db.invitations, invitationId); if (i) i.expires_at = now() - 1; return push(); },
    requestInfo: function (claimId, message) {
      var c = find(db.claims, claimId); if (c) { c.status = 'pending'; c.review_state = 'needs_info'; outbox(c, 'needs_info'); c.review_message = message || 'Please send a photo of something showing the café name and your name, such as a utility bill or a business bank letter.'; }
      return push();
    },
    rejectClaim: function (claimId, message) {
      var c = find(db.claims, claimId); if (c) { c.status = 'rejected'; c.review_state = null; c.review_message = message || 'We couldn\'t confirm you run this café.'; c.reviewed_at = now(); outbox(c, 'rejected'); }
      return push();
    },
    claims: function () { return db.claims.map(function (c) { return { id: c.id, cafe_name: c.cafe_name, status: c.status, review_state: c.review_state, user: user(c.user_id).email }; }); },
    /* What the invitation email would contain. Preview only: no email is sent. */
    inviteEmail: function (invitationId) {
      var i = find(db.invitations, invitationId); if (!i || i.status !== 'open') return null;
      return { to: i.email, cafe_name: find(db.businesses, i.business_id).name, role: i.role, link: '/cafes/invite/#t=' + i.token };
    },
    /* The confirmation and recovery emails Supabase would send. */
    confirmLink: function (email) {
      var u = db.users.filter(function (x) { return x.email === String(email).toLowerCase(); })[0];
      return u ? '/cafes/confirm/#dev_confirm=' + encodeURIComponent(u.id) : null;
    },
    confirmEmail: function (userId) {
      var u = user(userId); if (!u) return Promise.resolve(fail('invalid_or_expired'));
      u.email_confirmed = true; store.setItem(SESSION_KEY, JSON.stringify({ user_id: u.id, expires: now() + 12 * 3600000 }));
      return push().then(function () { return ok({ email: u.email }); });
    },
    /* Secure email change: one link to the current address, one to the new
       one. The email changes only once both have been opened. */
    emailChangeLink: function (userId, which) {
      var u = user(userId); which = which === 'current' ? 'current' : 'new';
      return u && u.pending_email ? '/cafes/confirm/#dev_email_change=' + encodeURIComponent(u.id) + '.' + which : null;
    },
    confirmEmailChange: function (userId, which) {
      var u = user(userId); if (!u || !u.pending_email) return Promise.resolve(fail('invalid_or_expired'));
      if (db.users.some(function (x) { return x.email === u.pending_email && x.id !== u.id; })) return Promise.resolve(fail('email_in_use'));
      u.pending_confirms[which === 'current' ? 'current' : 'new'] = true;
      if (!(u.pending_confirms.current && u.pending_confirms.new)) return push().then(function () { return ok({ partial: true }); });
      u.email = u.pending_email; delete u.pending_email; delete u.pending_confirms; u.email_confirmed = true;
      store.setItem(SESSION_KEY, JSON.stringify({ user_id: u.id, expires: now() + 12 * 3600000 }));
      return push().then(function () { return ok({ email: u.email, type: 'email_change' }); });
    },
    recoveryLink: function (email) {
      var u = db.users.filter(function (x) { return x.email === String(email).toLowerCase(); })[0];
      return u ? '/cafes/reset/#dev_recovery=' + encodeURIComponent(u.id) : null;
    },
    startRecovery: function (userId) {
      var u = user(userId); if (!u) return Promise.resolve(fail('invalid_or_expired'));
      store.setItem(SESSION_KEY, JSON.stringify({ user_id: u.id, expires: now() + 3600000, recovery: true }));
      return push().then(function () { return ok(); });
    },
    /* Cupd. admins can hide content (contract §10). */
    hideContent: function (cafeId, field, reason) {
      var p = profileOf(cafeId); p.hidden[field] = reason || 'Hidden by Cupd. while we check it.';
      return push();
    },
    unhideContent: function (cafeId, field) { var p = profileOf(cafeId); delete p.hidden[field]; return push(); },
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
