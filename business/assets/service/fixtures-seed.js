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

     Cupd Café        8 stamps → any drink     Treats (two owners)
     Cupd Café Quay   free profile only, with an Editor
     Little Fern      10 stamps → free coffee   Treats
     North Pour        6 stamps → pastry        Treats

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
      { id: 'u-owner', email: 'owner@example.com', name: 'Alex Morgan', username: 'alex.demo', email_confirmed: true },
      { id: 'u-owner2', email: 'chris@example.com', name: 'Chris Doyle', username: 'chris.demo', email_confirmed: true },
      { id: 'u-manager', email: 'manager@example.com', name: 'Priya Shah', username: 'priya.demo', email_confirmed: true },
      { id: 'u-barista', email: 'barista@example.com', name: 'Sam Kelly', username: 'sam.demo', email_confirmed: true },
      { id: 'u-barista2', email: 'jo@example.com', name: 'Jo Byrne', username: 'jo.demo', email_confirmed: true },
      { id: 'u-fern', email: 'fern@example.com', name: 'Dara Quinn', username: 'dara.demo', email_confirmed: true },
      { id: 'u-pour', email: 'pour@example.com', name: 'Lee Walsh', username: 'lee.demo', email_confirmed: true },
      { id: 'u-new', email: 'new@example.com', name: 'Robin Hale', username: 'robin.demo', email_confirmed: true },
      /* Owners whose claims were approved before café management existed
         (claimed in the app, v1). The backfill gives the clean case a café
         to manage without claiming again (contract §6). */
      { id: 'u-legacy', email: 'legacy@example.com', name: 'Morgan Reid', username: 'morgan.demo', email_confirmed: true },
      { id: 'u-legacy2', email: 'casey@example.com', name: 'Casey Lynn', username: 'casey.demo', email_confirmed: true },
    ];

    /* One café = one business (contract v2 §4). Each business has exactly one
       location, which carries the café's id. */
    var businesses = [
      { id: 'b-cupd', name: 'Cupd Café', status: 'active', is_test: true, created_at: now - 120 * DAY },
      { id: 'b-quay', name: 'Cupd Café Quay', status: 'active', is_test: true, created_at: now - 100 * DAY },
      { id: 'b-fern', name: 'Little Fern', status: 'active', is_test: true, created_at: now - 200 * DAY },
      { id: 'b-pour', name: 'North Pour', status: 'active', is_test: true, created_at: now - 90 * DAY },
    ];
    var locations = [
      { id: 'l-cupd', cafe_id: 'cafe-cupd', business_id: 'b-cupd', name: 'Cupd Café', address: '14 Market Street, Exampletown', join_code: 'CUPD7K3P', status: 'active' },
      { id: 'l-cupd-quay', cafe_id: 'cafe-cupd-quay', business_id: 'b-quay', name: 'Cupd Café Quay', address: '2 Quay Road, Exampletown', join_code: 'CUPDQ9X2', status: 'active' },
      { id: 'l-fern', cafe_id: 'cafe-fern', business_id: 'b-fern', name: 'Little Fern', address: '7 Mill Lane, Sampleford', join_code: 'FERN4MW8', status: 'active' },
      { id: 'l-pour', cafe_id: 'cafe-pour', business_id: 'b-pour', name: 'North Pour', address: '31 Harbour Row, Demoport', join_code: 'NRTH6TB1', status: 'active' },
    ];
    /* Roles per café: owner, editor, barista ("Treats staff"). */
    var members = [
      { id: 'm-1', business_id: 'b-cupd', user_id: 'u-owner', role: 'owner', status: 'active', created_at: now - 120 * DAY },
      { id: 'm-1b', business_id: 'b-cupd', user_id: 'u-owner2', role: 'owner', status: 'active', created_at: now - 110 * DAY },
      { id: 'm-2', business_id: 'b-quay', user_id: 'u-owner', role: 'owner', status: 'active', created_at: now - 100 * DAY },
      { id: 'm-2b', business_id: 'b-quay', user_id: 'u-manager', role: 'editor', status: 'active', created_at: now - 96 * DAY },
      { id: 'm-3', business_id: 'b-cupd', user_id: 'u-barista', role: 'barista', status: 'active', created_at: now - 80 * DAY },
      { id: 'm-4', business_id: 'b-cupd', user_id: 'u-barista2', role: 'barista', status: 'active', created_at: now - 60 * DAY },
      { id: 'm-5', business_id: 'b-fern', user_id: 'u-fern', role: 'owner', status: 'active', created_at: now - 200 * DAY },
      { id: 'm-6', business_id: 'b-fern', user_id: 'u-barista', role: 'barista', status: 'active', created_at: now - 50 * DAY },
      { id: 'm-7', business_id: 'b-pour', user_id: 'u-pour', role: 'owner', status: 'active', created_at: now - 90 * DAY },
      { id: 'm-8', business_id: 'b-pour', user_id: 'u-barista', role: 'barista', status: 'active', created_at: now - 40 * DAY },
    ];
    /* Email invitations (§5). The token only ever appears in the (simulated) email. */
    var invitations = [
      { id: 'inv-1', business_id: 'b-cupd', email: 'new.starter@example.com', role: 'barista', invited_by: 'u-owner', token: 'devtok-' + Math.floor(rnd() * 1e12).toString(36) + 'a', status: 'open', created_at: now - 2 * DAY, expires_at: now + 5 * DAY },
      { id: 'inv-2', business_id: 'b-fern', email: 'new@example.com', role: 'editor', invited_by: 'u-fern', token: 'devtok-' + Math.floor(rnd() * 1e12).toString(36) + 'b', status: 'open', created_at: now - 1 * DAY, expires_at: now + 6 * DAY },
    ];

    var programmes = {
      'b-cupd': { id: 'p-cupd', name: 'Cupd Café regulars', stamps_required: 8, max_stamps_per_visit: 2, cooldown_minutes: 10, daily_cap: 5, status: 'active',
        eligible_purchases: 'Any hot or iced drink.', terms: 'One stamp per drink, up to two per visit. Rewards can’t be exchanged for cash.', wallet_approval: true, updated_at: now - 30 * DAY },
      'b-fern': { id: 'p-fern', name: 'Fern card', stamps_required: 10, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active',
        eligible_purchases: 'Any coffee.', terms: 'One stamp per visit.', wallet_approval: false, updated_at: now - 60 * DAY },
      'b-pour': { id: 'p-pour', name: 'Pour points', stamps_required: 6, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active',
        eligible_purchases: 'Any purchase over £3.', terms: 'One stamp per visit.', wallet_approval: false, updated_at: now - 20 * DAY },
    };
    var rewards = [
      { id: 'r-cupd-drink', business_id: 'b-cupd', name: 'Any drink', stamps_cost: 8, status: 'active' },
      { id: 'r-cupd-cake', business_id: 'b-cupd', name: 'Slice of cake', stamps_cost: 6, status: 'active' },
      { id: 'r-fern-coffee', business_id: 'b-fern', name: 'Free coffee', stamps_cost: 10, status: 'active' },
      { id: 'r-pour-pastry', business_id: 'b-pour', name: 'Any pastry', stamps_cost: 6, status: 'active' },
    ];
    var brand = {
      'b-cupd': { display_name: 'Cupd Café', logo: null, bg: '#1F2A24', fg: '#F5F1E8', label: '#C9B99A' },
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
      'l-cupd': ['u-barista', 'u-barista2', 'u-owner'],
      'l-fern': ['u-barista', 'u-fern'],
      'l-pour': ['u-barista', 'u-pour'],
    };
    var plan = [
      { b: 'b-cupd', locs: ['l-cupd'], pool: 120, perDay: 30 },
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
      ledger.push({ id: nextEntry++, business_id: e.business_id, location_id: e.location_id, card_id: e.card_id, customer_id: e.customer_id, type: 'reversal', stamp_delta: -e.stamp_delta, reverses_entry_id: e.id, reason: 'Stamped twice by mistake.', staff_user_id: e.business_id === 'b-cupd' ? 'u-owner' : e.staff_user_id, created_at: e.created_at + 4 * 60000, balance_after: card.balance });
      e.reversed = true;
    });

    // the shared demo customer: independent balances at each café
    [['b-cupd', 'l-cupd', 6], ['b-fern', 'l-fern', 9], ['b-pour', 'l-pour', 6]].forEach(function (x, j) {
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
    /* One Cupd. Treats subscription per café (£19.99 a month each). Cupd Café
       Quay has none, to show starting Treats. */
    var subs = {
      'b-cupd': { plan_code: 'treats', status: 'active', current_period_end: iso(19), cancel_at_period_end: false, mode: 'test', started_at: iso(-41) },
      'b-fern': { plan_code: 'treats', status: 'active', current_period_end: iso(11), cancel_at_period_end: false, mode: 'test', started_at: iso(-109) },
      'b-pour': { plan_code: 'treats', status: 'active', current_period_end: iso(19), cancel_at_period_end: false, mode: 'test', started_at: iso(-72) },
    };
    var profiles = {
      'cafe-cupd': full(),
      'cafe-cupd-quay': partial(),
      'cafe-fern': fern(),
      'cafe-pour': blankProfile(),
    };
    var media = seedMedia(now);
    var revisions = [
      { id: 'rev-1', cafe_id: 'cafe-cupd', changed_fields: ['opening_hours'], actor: 'u-owner', created_at: now - 9 * DAY },
      { id: 'rev-2', cafe_id: 'cafe-cupd', changed_fields: ['story', 'coffee'], actor: 'u-owner2', created_at: now - 20 * DAY },
      { id: 'rev-3', cafe_id: 'cafe-cupd', changed_fields: ['description', 'website_url', 'socials'], actor: 'u-owner', created_at: now - 110 * DAY },
      { id: 'rev-4', cafe_id: 'cafe-cupd-quay', changed_fields: ['description'], actor: 'u-manager', created_at: now - 3 * DAY },
    ];

    var audit = [
      { id: 1, business_id: 'b-cupd', actor: 'u-owner', action: 'programme.saved', detail: 'Set 8 stamps for any drink; added "Slice of cake" at 6.', created_at: now - 30 * DAY },
      { id: 2, business_id: 'b-cupd', actor: 'u-owner', action: 'team.invited', detail: 'Invited n•••@example.com as Treats staff.', created_at: now - 2 * DAY },
      { id: 3, business_id: 'b-cupd', actor: 'u-owner', action: 'brand.saved', detail: 'Updated colours.', created_at: now - 25 * DAY },
    ];
    var auditId = 4;
    ledger.filter(function (e) { return e.type === 'reversal'; }).forEach(function (e) {
      audit.push({ id: auditId++, business_id: e.business_id, actor: e.staff_user_id, action: 'ledger.reversed', detail: 'Reversed entry #' + e.reverses_entry_id + ': ' + e.reason, created_at: e.created_at });
    });

    return {
      version: 5,
      seededAt: now,
      flag: 'allowlist',                      // cupd_feature_flags.business_loyalty
      cmFlag: 'allowlist',                    // cupd_feature_flags.cafe_management
      approvalFlag: 'allowlist',              // cupd_feature_flags.wallet_approval (on for the fictional test accounts)
      approvals: [],                          // redemption approval requests (Treats Card + phone)
      reports: [],                            // customer "not me?" reports on redemptions
      testAccounts: users.map(function (u) { return u.id; }),
      password: PASSWORD,
      users: users, customers: customers, businesses: businesses, locations: locations, members: members, invitations: invitations,
      programmes: programmes, rewards: rewards, brand: brand, cards: cards, ledger: ledger, nextEntry: nextEntry, nextCard: nextCard,
      sessions: [], tokens: [], idempotency: {}, rate: {},
      audit: audit, nextAudit: auditId,
      subs: subs, checkouts: [],
      profiles: profiles, media: media, revisions: revisions, reports_content: [], directory: directory(),
      claims: [
        { id: 'claim-1', user_id: 'u-new', cafe_id: 'cafe-corner', cafe_name: 'Corner Cup', cafe_address: '9 Bridge Street, Exampletown', business_name: 'Corner Cup Ltd', business_email: 'hello@cornercup.example', note: '', status: 'pending', review_state: null, review_message: null, created_at: now - 1 * DAY },
        { id: 'claim-2', user_id: 'u-new', cafe_id: 'cafe-kiln', cafe_name: 'Kiln Coffee House', cafe_address: 'Unit 2, Old Pottery Yard, Sampleford', business_name: 'Kiln Coffee House', business_email: 'robin@gmail.example', note: '', status: 'pending', review_state: 'needs_info', review_message: 'Thanks, Robin. We couldn’t match this email to Kiln Coffee House. Could you resend the claim from an address on the café’s own website, or add a note with the café’s phone number so we can call you there?', created_at: now - 4 * DAY },
        { id: 'claim-0', user_id: 'u-owner', cafe_id: 'cafe-cupd', cafe_name: 'Cupd Café', cafe_address: '14 Market Street, Exampletown', business_name: 'Cupd Café', business_email: 'alex@cupdcafe.example', note: '', status: 'approved', review_state: null, review_message: null, created_at: now - 125 * DAY },
        /* v1 claims made in the app and approved before café management. */
        { id: 'claim-v1-a', user_id: 'u-legacy', cafe_id: 'cafe-tidewater', cafe_name: 'Tidewater Coffee', cafe_address: '3 Strand Road, Demoport', business_name: 'Tidewater Coffee', business_email: 'morgan@tidewater.example', note: '', status: 'approved', review_state: null, review_message: null, source: 'app_v1', created_at: now - 300 * DAY, reviewed_at: now - 298 * DAY },
        { id: 'claim-v1-b', user_id: 'u-legacy2', cafe_id: 'cafe-small-hours', cafe_name: 'The Small Hours', cafe_address: '21 Abbey Lane, Sampleford', business_name: 'Small Hours Ltd', business_email: 'casey@smallhours.example', note: '', status: 'approved', review_state: null, review_message: null, source: 'app_v1', created_at: now - 280 * DAY, reviewed_at: now - 279 * DAY },
        { id: 'claim-v1-c', user_id: 'u-new', cafe_id: 'cafe-small-hours', cafe_name: 'The Small Hours', cafe_address: '21 Abbey Lane, Sampleford', business_name: 'The Small Hours', business_email: 'robin@gmail.example', note: '', status: 'approved', review_state: null, review_message: null, source: 'app_v1', created_at: now - 200 * DAY, reviewed_at: now - 199 * DAY },
      ],
      onboarding: {}, evidence: [], backfills: [],
    };
  }


  /* ---------------------------------------------------------------- café profiles
     Contract v2 §7 fields. Menus are image and PDF uploads (§8), never text. */
  var PH = '/cafes/assets/photos/';
  function weekly(open, close, sat, sun) {
    var w = [];
    for (var d = 1; d <= 5; d++) w.push({ day: d, opens: open, closes: close });
    if (sat) w.push({ day: 6, opens: sat[0], closes: sat[1] });
    if (sun) w.push({ day: 7, opens: sun[0], closes: sun[1] });
    return w;
  }
  function blankProfile() {
    return { version: 1, hidden: {}, fields: { description: null, story: null, website_url: null, socials: null, contact_email: null, contact_phone: null,
      coffee: null, dietary_options: null, amenities: null, opening_hours: null } };
  }
  function full() {
    var p = blankProfile();
    p.version = 7;
    p.fields = {
      description: 'Small-batch coffee and slow mornings by the market.',
      story: 'We opened in 2019 with one grinder and a borrowed table. Our coffee is roasted 20 minutes away and changes with the seasons, and everything on the counter is baked in our own kitchen before 7am. Come for a quick espresso or stay for the afternoon. There’s always a seat by the window.',
      website_url: 'https://cupdcafe.example', socials: { instagram: 'cupd.cafe', tiktok: null, facebook: null, x: null },
      contact_email: 'hello@cupdcafe.example', contact_phone: '028 9000 0000',
      coffee: { roasters: [{ name: 'Example Roasting Co.', website_url: 'https://roaster.example' }],
        beans: [{ name: 'House espresso', roaster: 'Example Roasting Co.', origin: 'Brazil and Colombia', notes: 'Milk chocolate, hazelnut' },
          { name: 'Filter of the month', roaster: 'Example Roasting Co.', origin: 'Ethiopia', notes: 'Peach, jasmine' }] },
      dietary_options: ['oat_milk', 'soy_milk', 'decaf', 'vegan_food', 'gluten_free_food'],
      amenities: ['wifi', 'dog_friendly', 'step_free_access', 'reusable_cup_discount'],
      opening_hours: { weekly: weekly('07:30', '17:00', ['08:30', '17:00'], ['10:00', '15:00']), notes: 'Closed 25 and 26 December.' },
    };
    return p;
  }
  function partial() {
    var p = blankProfile();
    p.version = 2;
    p.fields.description = 'Takeaway coffee on the quay, on your way to the ferry.';
    return p;
  }
  function fern() {
    var p = full();
    p.version = 4;
    p.fields.description = 'A tiny café with a big filter list, at the top of Mill Lane.';
    p.fields.website_url = null; p.fields.socials = { instagram: 'little.fern.demo', tiktok: null, facebook: null, x: null };
    p.fields.contact_email = null; p.fields.contact_phone = null;
    p.fields.opening_hours = { weekly: weekly('08:00', '16:00', ['09:00', '16:00'], null), notes: null };
    return p;
  }
  function seedMedia(now) {
    var m = function (id, cafe, kind, file, w, h, caption, sort) {
      return { id: id, cafe_id: cafe, kind: kind, url: file.indexOf('/') === 0 ? file : PH + file, mime: /\.pdf$/.test(file) ? 'application/pdf' : 'image/svg+xml', bytes: 0,
        width: w, height: h, caption: caption || null, sort: sort || 0, status: 'ready', hidden_reason: null, sample: true, created_at: now - 30 * DAY };
    };
    return [
      m('md-1', 'cafe-cupd', 'cover', 'counter.svg', 2400, 1200),
      m('md-2', 'cafe-cupd', 'gallery', 'latte.svg', 1600, 1200, 'Oat flat white', 1),
      m('md-3', 'cafe-cupd', 'gallery', 'pastry.svg', 1600, 1200, 'Cardamom buns, baked here', 2),
      m('md-4', 'cafe-cupd', 'gallery', 'window.svg', 1600, 1200, 'The window seat', 3),
      m('md-5', 'cafe-cupd', 'menu_image', 'menu.svg', 1200, 1700, 'Drinks and bakes', 1),
      m('md-6', 'cafe-fern', 'cover', 'window.svg', 2400, 1200),
      m('md-7', 'cafe-fern', 'gallery', 'beans.svg', 1600, 1200, 'This week’s filter', 1),
      m('md-8', 'cafe-fern', 'menu_image', 'menu.svg', 1200, 1700, 'Menu', 1),
    ];
  }
  /* Fictional cafés in the Cupd. directory, for the claim journey. */
  function directory() {
    var c = function (id, name, address, claimed, cupds, rating) { return { id: id, name: name, address: address, claimed: claimed, cupds: cupds, rating: rating, people: Math.round(cupds * 0.7) }; };
    return [
      c('cafe-cupd', 'Cupd Café', '14 Market Street, Exampletown', true, 212, 8.6),
      c('cafe-cupd-quay', 'Cupd Café Quay', '2 Quay Road, Exampletown', true, 63, 8.1),
      c('cafe-fern', 'Little Fern', '7 Mill Lane, Sampleford', true, 140, 8.8),
      c('cafe-pour', 'North Pour', '31 Harbour Row, Demoport', true, 37, 7.9),
      c('cafe-corner', 'Corner Cup', '9 Bridge Street, Exampletown', false, 44, 7.8),
      Object.assign(c('cafe-tidewater', 'Tidewater Coffee', '3 Strand Road, Demoport', true, 88, 8.4), { owner_user_id: 'u-legacy' }),
      Object.assign(c('cafe-small-hours', 'The Small Hours', '21 Abbey Lane, Sampleford', true, 51, 8.2), { owner_user_id: 'u-legacy2' }),
      c('cafe-lantern', 'Lantern Lane Café', '5 Lantern Lane, Exampletown', false, 19, 7.6),
      c('cafe-kiln', 'Kiln Coffee House', 'Unit 2, Old Pottery Yard, Sampleford', false, 72, 8.5),
      c('cafe-bramble', 'Bramble & Bean', '40 Main Street, Demoport', false, 33, 8.0),
      c('cafe-morning-field', 'Morning Field', '12 Green Road, Exampletown', false, 26, 7.4),
    ];
  }
  /* Café insights (§9a): aggregates only, counts 1–4 returned as null. */
  function insights(id, now, fromMs, toMs) {
    var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    var rnd = mulberry32(h);
    var sup = function (n) { return n >= 1 && n <= 4 ? null : n; };
    var to = toMs || now, from = fromMs || to - 27 * DAY;
    var days = Math.max(1, Math.round((to - from) / DAY) + 1);
    var weekly = [];
    for (var w = 11; w >= 0; w--) { var start = new Date(to - (w * 7 + 6) * DAY); weekly.push({ week_start: start.toISOString().slice(0, 10), cupds: sup(Math.max(0, 2 + Math.floor(rnd() * 14) + (11 - w) - (h % 5))) }); }
    var base = Math.round(days / 7 * (8 + (h % 9)));
    var cupds = base, prev = Math.round(base * (0.8 + rnd() * 0.3));
    var by = {}; var total = 0;
    for (var sc = 1; sc <= 10; sc++) { var n = sc < 5 ? Math.floor(rnd() * 3) : sc < 7 ? Math.floor(rnd() * 6) + 1 : Math.floor(rnd() * 12) + sc - 3; total += n; by[sc] = sup(n); }
    var drinks = ['flat white', 'oat latte', 'espresso', 'cortado', 'iced latte', 'filter', 'cappuccino'];
    var top = drinks.map(function (d) { return { drink: d, cupds: Math.floor(rnd() * cupds * 0.4) + 2 }; }).filter(function (x) { return x.cupds >= 5; }).sort(function (a, b) { return b.cupds - a.cupds; }).slice(0, 5);
    return {
      from: new Date(from).toISOString().slice(0, 10), to: new Date(to).toISOString().slice(0, 10), suppression_threshold: 5,
      cupds: sup(cupds), cupds_previous_period: sup(prev),
      people: sup(Math.round(cupds * 0.72)), first_time_people: sup(Math.round(cupds * 0.31)),
      rating: { average: Math.round((7.4 + rnd() * 1.4) * 10) / 10, count: sup(total), by_score: by },
      want_to_try_saves: sup(8 + Math.floor(rnd() * 40)),
      weekly: weekly, top_drinks: top,
    };
  }

  window.CupdBizFixtureSeed = { build: seed, password: PASSWORD, blankProfile: blankProfile, insights: insights };
})();
