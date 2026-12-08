/* ==========================================================================
   Cupd. Business: DEVELOPMENT FIXTURES (fictional data only)
   --------------------------------------------------------------------------
   Builds the starting state of the fixture backend. Every business, café,
   person and number here is invented. Nothing refers to a real Cupd. user
   or one of the claimed cafés. Generated from a fixed seed, so it's the
   same every time.

   Three fictional cafés with different reward thresholds, and one shared
   fictional customer (Jamie, member CP-DEMO-0001) who has an independent
   balance at each:

     Halfway Coffee   2 locations   8 stamps → any drink     Founding Partner (trial)
     Little Fern      1 location   10 stamps → free coffee    Standard Partner
     North Pour       1 location    6 stamps → pastry         Standard Partner

   Fixture QR codes use the CUPD:DEV: prefix, which the real backend
   rejects, so they can never be mistaken for real customer codes.
   ========================================================================== */
(function () {
  'use strict';

  var PASSWORD = 'cupd-demo';
  var DAY = 86400000;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var FIRST = ['Robin', 'Sasha', 'Morgan', 'Alex', 'Jordan', 'Casey', 'Riley', 'Quinn', 'Avery', 'Rowan', 'Ellis', 'Sam',
    'Kit', 'Noor', 'Ola', 'Femi', 'Aoife', 'Cian', 'Niamh', 'Ravi', 'Mei', 'Tomasz', 'Lena', 'Oskar', 'Ines', 'Yusuf'];
  var LAST = 'ABCDEFGHJKLMNOPRSTW';

  function seed(now) {
    now = now || Date.now();
    var rnd = mulberry32(20261204);
    var pick = function (a) { return a[Math.floor(rnd() * a.length)]; };

    var users = [
      { id: 'u-owner', email: 'owner@example.com', name: 'Alex Morgan', username: 'alex.demo' },
      { id: 'u-manager', email: 'manager@example.com', name: 'Priya Shah', username: 'priya.demo' },
      { id: 'u-barista', email: 'barista@example.com', name: 'Sam Kelly', username: 'sam.demo' },
      { id: 'u-barista2', email: 'jo@example.com', name: 'Jo Byrne', username: 'jo.demo' },
      { id: 'u-fern', email: 'fern@example.com', name: 'Dara Quinn', username: 'dara.demo' },
      { id: 'u-pour', email: 'pour@example.com', name: 'Lee Walsh', username: 'lee.demo' },
      { id: 'u-new', email: 'new@example.com', name: 'Robin Hale', username: 'robin.demo' },
    ];

    var businesses = [
      { id: 'b-halfway', name: 'Halfway Coffee', status: 'active', is_test: true, created_at: now - 120 * DAY },
      { id: 'b-fern', name: 'Little Fern', status: 'active', is_test: true, created_at: now - 200 * DAY },
      { id: 'b-pour', name: 'North Pour', status: 'active', is_test: true, created_at: now - 90 * DAY },
    ];
    var locations = [
      { id: 'l-halfway-market', business_id: 'b-halfway', name: 'Market Street', address: '14 Market Street, Exampletown', join_code: 'HFWY7K3P', status: 'active' },
      { id: 'l-halfway-quay', business_id: 'b-halfway', name: 'Quay Road', address: '2 Quay Road, Exampletown', join_code: 'HFWY9QX2', status: 'active' },
      { id: 'l-fern', business_id: 'b-fern', name: 'Mill Lane', address: '7 Mill Lane, Sampleford', join_code: 'FERN4MW8', status: 'active' },
      { id: 'l-pour', business_id: 'b-pour', name: 'Harbour Row', address: '31 Harbour Row, Demoport', join_code: 'NRTH6TB1', status: 'active' },
    ];
    var members = [
      { id: 'm-1', business_id: 'b-halfway', user_id: 'u-owner', role: 'owner', location_id: null, status: 'active', created_at: now - 120 * DAY },
      { id: 'm-2', business_id: 'b-halfway', user_id: 'u-manager', role: 'manager', location_id: 'l-halfway-quay', status: 'active', created_at: now - 100 * DAY },
      { id: 'm-3', business_id: 'b-halfway', user_id: 'u-barista', role: 'barista', location_id: null, status: 'active', created_at: now - 80 * DAY },
      { id: 'm-4', business_id: 'b-halfway', user_id: 'u-barista2', role: 'barista', location_id: 'l-halfway-market', status: 'active', created_at: now - 60 * DAY },
      { id: 'm-5', business_id: 'b-fern', user_id: 'u-fern', role: 'owner', location_id: null, status: 'active', created_at: now - 200 * DAY },
      { id: 'm-6', business_id: 'b-fern', user_id: 'u-barista', role: 'barista', location_id: null, status: 'active', created_at: now - 50 * DAY },
      { id: 'm-7', business_id: 'b-pour', user_id: 'u-pour', role: 'owner', location_id: null, status: 'active', created_at: now - 90 * DAY },
      { id: 'm-8', business_id: 'b-pour', user_id: 'u-barista', role: 'barista', location_id: null, status: 'active', created_at: now - 40 * DAY },
      { id: 'm-9', business_id: 'b-halfway', user_id: null, invited_email: 'new.starter@example.com', role: 'barista', location_id: 'l-halfway-quay', status: 'invited', created_at: now - 2 * DAY },
    ];

    var programmes = {
      'b-halfway': { id: 'p-halfway', name: 'Halfway regulars', stamps_required: 8, max_stamps_per_visit: 2, cooldown_minutes: 10, daily_cap: 5, status: 'active',
        eligible_purchases: 'Any hot or iced drink.', terms: 'One stamp per drink, up to two per visit. Rewards can’t be exchanged for cash.', wallet_approval: true, updated_at: now - 30 * DAY },
      'b-fern': { id: 'p-fern', name: 'Fern card', stamps_required: 10, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active',
        eligible_purchases: 'Any coffee.', terms: 'One stamp per visit.', wallet_approval: false, updated_at: now - 60 * DAY },
      'b-pour': { id: 'p-pour', name: 'Pour points', stamps_required: 6, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active',
        eligible_purchases: 'Any purchase over £3.', terms: 'One stamp per visit.', wallet_approval: false, updated_at: now - 20 * DAY },
    };
    var rewards = [
      { id: 'r-halfway-drink', business_id: 'b-halfway', name: 'Any drink', stamps_cost: 8, status: 'active' },
      { id: 'r-halfway-cake', business_id: 'b-halfway', name: 'Slice of cake', stamps_cost: 6, status: 'active' },
      { id: 'r-fern-coffee', business_id: 'b-fern', name: 'Free coffee', stamps_cost: 10, status: 'active' },
      { id: 'r-pour-pastry', business_id: 'b-pour', name: 'Any pastry', stamps_cost: 6, status: 'active' },
    ];
    var brand = {
      'b-halfway': { display_name: 'Halfway Coffee', logo: null, bg: '#1F2A24', fg: '#F5F1E8', label: '#C9B99A' },
      'b-fern': { display_name: 'Little Fern', logo: null, bg: '#E7E1D2', fg: '#17261C', label: '#4F6B57' },
      'b-pour': { display_name: 'North Pour', logo: null, bg: '#111111', fg: '#F5F1E8', label: '#A88A63' },
    };

    /* customers: the shared demo customer plus fictional regulars */
    var customers = [{ id: 'c-jamie', display_name: 'Jamie (demo)', username: 'jamie.demo', member_number: 'CP-DEMO-0001', created_at: now - 300 * DAY }];
    for (var i = 1; i <= 150; i++) {
      var n = String(i).padStart(4, '0');
      customers.push({ id: 'c-' + n, display_name: pick(FIRST) + ' ' + pick(LAST.split('')) + '.', username: 'guest' + n + '.demo', member_number: 'CP-DEMO-' + n, created_at: now - Math.floor(rnd() * 400) * DAY });
    }

    var cards = [], ledger = [], nextEntry = 1, nextCard = 1;
    var staffFor = {
      'l-halfway-market': ['u-barista', 'u-barista2', 'u-owner'],
      'l-halfway-quay': ['u-barista', 'u-manager'],
      'l-fern': ['u-barista', 'u-fern'],
      'l-pour': ['u-barista', 'u-pour'],
    };
    var plan = [
      { b: 'b-halfway', locs: ['l-halfway-market', 'l-halfway-quay'], pool: 120, perDay: 34 },
      { b: 'b-fern', locs: ['l-fern'], pool: 70, perDay: 18 },
      { b: 'b-pour', locs: ['l-pour'], pool: 45, perDay: 11 },
    ];
    var DAYS = 42;
    var HOURS = [7, 7, 8, 8, 8, 9, 9, 10, 10, 11, 12, 12, 13, 14, 15, 16];

    plan.forEach(function (p) {
      var prog = programmes[p.b];
      var rew = rewards.filter(function (r) { return r.business_id === p.b; }).sort(function (a, z) { return z.stamps_cost - a.stamps_cost; });
      var pool = customers.slice(1).sort(function () { return rnd() - 0.5; }).slice(0, p.pool);
      var cardOf = {};
      var joinDay = {};
      pool.forEach(function (c) { joinDay[c.id] = Math.floor(rnd() * DAYS * 1.6) - Math.floor(DAYS * 0.6); });
      for (var d = DAYS; d >= 0; d--) {
        var dayStart = new Date(now - d * DAY); dayStart.setHours(0, 0, 0, 0);
        var weekend = dayStart.getDay() === 0 || dayStart.getDay() === 6;
        var count = Math.round(p.perDay * (weekend ? 1.25 : 1) * (0.75 + rnd() * 0.5));
        var seen = {};
        for (var k = 0; k < count; k++) {
          var c = pool[Math.floor(Math.pow(rnd(), 1.7) * pool.length)];
          if (seen[c.id] || joinDay[c.id] > DAYS - d) continue;
          seen[c.id] = true;
          var ts = dayStart.getTime() + (pick(HOURS) * 60 + Math.floor(rnd() * 60)) * 60000;
          if (ts > now - 5 * 60000) continue;
          var loc = p.locs[Math.floor(rnd() * p.locs.length)];
          var staff = pick(staffFor[loc]);
          var card = cardOf[c.id];
          if (!card) {
            card = { id: 'card-' + (nextCard++), business_id: p.b, customer_id: c.id, balance: 0, lifetime_stamps: 0, lifetime_redemptions: 0, created_at: ts, last_visit: ts };
            cardOf[c.id] = card; cards.push(card);
          }
          // redeem when a reward is affordable (most of the time)
          var affordable = rew.filter(function (r) { return card.balance >= r.stamps_cost; });
          if (affordable.length && rnd() < 0.7) {
            var r = affordable[0];
            card.balance -= r.stamps_cost; card.lifetime_redemptions++;
            ledger.push({ id: nextEntry++, business_id: p.b, location_id: loc, card_id: card.id, customer_id: c.id, type: 'redeem', stamp_delta: -r.stamps_cost, reward_name: r.name, staff_user_id: staff, created_at: ts - 30000, balance_after: card.balance });
          }
          var s = prog.max_stamps_per_visit > 1 && rnd() < 0.25 ? 2 : 1;
          card.balance += s; card.lifetime_stamps += s; card.last_visit = ts;
          ledger.push({ id: nextEntry++, business_id: p.b, location_id: loc, card_id: card.id, customer_id: c.id, type: 'stamp', stamp_delta: s, staff_user_id: staff, created_at: ts, balance_after: card.balance });
        }
      }
    });

    // a couple of reversals, to show the audit trail
    [40, 400].forEach(function (idx) {
      var e = ledger[idx];
      if (!e || e.type !== 'stamp') return;
      var card = cards.filter(function (c) { return c.id === e.card_id; })[0];
      card.balance -= e.stamp_delta; card.lifetime_stamps -= e.stamp_delta;
      ledger.push({ id: nextEntry++, business_id: e.business_id, location_id: e.location_id, card_id: e.card_id, customer_id: e.customer_id, type: 'reversal', stamp_delta: -e.stamp_delta, reverses_entry_id: e.id, reason: 'Stamped twice by mistake.', staff_user_id: e.business_id === 'b-halfway' ? 'u-owner' : e.staff_user_id, created_at: e.created_at + 4 * 60000, balance_after: card.balance });
      e.reversed = true;
    });

    // the shared demo customer: independent balances at each café
    [['b-halfway', 'l-halfway-market', 6], ['b-fern', 'l-fern', 9], ['b-pour', 'l-pour', 6]].forEach(function (x, j) {
      var card = { id: 'card-jamie-' + j, business_id: x[0], customer_id: 'c-jamie', balance: 0, lifetime_stamps: 0, lifetime_redemptions: 0, created_at: now - 40 * DAY, last_visit: 0 };
      cards.push(card);
      for (var v = 0; v < x[2]; v++) {
        var ts = now - (x[2] - v) * 3 * DAY - (j * 2 + 3) * 3600000;
        card.balance++; card.lifetime_stamps++; card.last_visit = ts;
        ledger.push({ id: nextEntry++, business_id: x[0], location_id: x[1], card_id: card.id, customer_id: 'c-jamie', type: 'stamp', stamp_delta: 1, staff_user_id: 'u-barista', created_at: ts, balance_after: card.balance });
      }
    });
    ledger.sort(function (a, z) { return a.created_at - z.created_at; });

    var iso = function (days) { return new Date(now + days * DAY).toISOString(); };
    var subscriptions = {
      'b-halfway': { plan_code: 'founding_partner', status: 'trialing', quantity: 2, trial_end: iso(19), current_period_end: iso(19), offer_ends: iso(19 + 365), cancel_at_period_end: false, payment_method: 'Visa ending 4242 (test)', provider: 'stripe', mode: 'test' },
      'b-fern': { plan_code: 'standard_partner', status: 'active', quantity: 1, current_period_end: iso(11), cancel_at_period_end: false, payment_method: 'Mastercard ending 4444 (test)', provider: 'stripe', mode: 'test' },
      'b-pour': { plan_code: 'standard_partner', status: 'active', quantity: 1, current_period_end: iso(23), cancel_at_period_end: false, payment_method: 'Visa ending 4242 (test)', provider: 'stripe', mode: 'test' },
    };
    var invoices = {
      'b-halfway': [],
      'b-fern': [1, 2, 3, 4].map(function (m) { return { number: 'DEV-FERN-' + String(5 - m).padStart(3, '0'), date: iso(11 - 30 * m), quantity: 1, amount: 1999, status: 'paid' }; }),
      'b-pour': [1, 2].map(function (m) { return { number: 'DEV-POUR-' + String(3 - m).padStart(3, '0'), date: iso(23 - 30 * m), quantity: 1, amount: 1999, status: 'paid' }; }),
    };

    var audit = [
      { id: 1, business_id: 'b-halfway', actor: 'u-owner', action: 'programme.saved', detail: 'Set 8 stamps for any drink; added "Slice of cake" at 6.', created_at: now - 30 * DAY },
      { id: 2, business_id: 'b-halfway', actor: 'u-owner', action: 'staff.invited', detail: 'Invited new.starter@example.com as barista at Quay Road.', created_at: now - 2 * DAY },
      { id: 3, business_id: 'b-halfway', actor: 'u-owner', action: 'brand.saved', detail: 'Updated colours.', created_at: now - 25 * DAY },
    ];
    var auditId = 4;
    ledger.filter(function (e) { return e.type === 'reversal'; }).forEach(function (e) {
      audit.push({ id: auditId++, business_id: e.business_id, actor: e.staff_user_id, action: 'ledger.reversed', detail: 'Reversed entry #' + e.reverses_entry_id + ': ' + e.reason, created_at: e.created_at });
    });

    return {
      version: 3,
      seededAt: now,
      flag: 'allowlist',                      // cupd_feature_flags.business_loyalty
      approvalFlag: 'allowlist',              // cupd_feature_flags.wallet_approval (on for the fictional test accounts)
      approvals: [],                          // redemption approval requests (Treats Card + phone)
      reports: [],                            // customer "not me?" reports on redemptions
      testAccounts: users.map(function (u) { return u.id; }),
      password: PASSWORD,
      users: users, customers: customers, businesses: businesses, locations: locations, members: members,
      programmes: programmes, rewards: rewards, brand: brand, cards: cards, ledger: ledger, nextEntry: nextEntry, nextCard: nextCard,
      sessions: [], tokens: [], idempotency: {}, rate: {},
      audit: audit, nextAudit: auditId,
      subscriptions: subscriptions, invoices: invoices,
      foundingPlacesUsed: 6,                  // programme-wide, from commercial_plan_places_used
      claims: [
        { id: 'claim-1', user_id: 'u-new', cafe_id: 'cafe-corner', cafe_name: 'Corner Cup', address: '9 Bridge Street, Exampletown', status: 'approved', submitted_at: now - 12 * DAY },
        { id: 'claim-2', user_id: 'u-new', cafe_id: 'cafe-corner-2', cafe_name: 'Corner Cup Kiosk', address: 'Station Concourse, Exampletown', status: 'pending', submitted_at: now - 2 * DAY },
      ],
      onboarding: {},
    };
  }

  window.CupdBizFixtureSeed = { build: seed, password: PASSWORD };
})();
