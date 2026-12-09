/* ==========================================================================
   Cupd. Business: SERVICE LAYER
   --------------------------------------------------------------------------
   Every business page talks to the backend through window.CupdBizService
   and nothing else. Two backends sit behind it:

     fixtures   fictional development data, in this browser (and shared via
                the local dev server). Allowed ONLY on development hosts:
                localhost, 127.0.0.1, *.local and private network addresses.
     supabase   the real backend through supabase-adapter.js. Prepared, off.

   On any other host with fixtures selected, every call refuses with
   'not_configured', so the live site can never show or record pretend
   transactions as if they were real.

   All calls return a Promise of { ok:true, … } or { ok:false, code }.
   Network failures resolve as { ok:false, code:'network' }.
   ========================================================================== */
(function () {
  'use strict';

  var cfg = (window.CUPD_BUSINESS && window.CUPD_BUSINESS.service) || { backend: 'fixtures' };

  function isDevHost(h) {
    h = h || location.hostname;
    return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || /\.local$/.test(h) ||
      /^10\./.test(h) || /^192\.168\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
  }

  /* demo: the public demo, in this tab only (see fixtures.js). It never
     loads Supabase, so nothing can reach the real backend. */
  var mode = window.CupdBizDemo ? 'demo' : cfg.backend === 'supabase' ? 'supabase' : (isDevHost() ? 'fixtures' : 'unavailable');
  var backend = null, readyPromise;
  if (mode === 'fixtures' || mode === 'demo') {
    backend = window.CupdBizFixtures.api;
    readyPromise = window.CupdBizFixtures.ready();
  } else if (mode === 'supabase') {
    backend = window.CupdBizSupabaseAdapter.create(cfg.supabase || {});
    readyPromise = Promise.resolve();
  } else {
    readyPromise = Promise.resolve();
  }

  var MESSAGES = {
    not_signed_in: 'Please sign in again.',
    invalid_credentials: 'That email and password don’t match a Cupd. account.',
    feature_unavailable: 'Cupd. Business isn’t switched on for this account yet.',
    not_configured: 'Cupd. Business isn’t open yet.',
    network: 'You’re offline or the connection dropped. Nothing was saved. Try again.',
    server_error: 'Something went wrong on our side. Nothing was saved. Try again.',
    forbidden: 'Your account doesn’t have access to this.',
    not_found: 'We couldn’t find that.',
    not_entitled: 'Loyalty isn’t active for this location. The owner can check the subscription.',
    no_active_program: 'This café hasn’t set up its loyalty programme yet.',
    program_inactive: 'The loyalty programme is paused. The owner can switch it back on.',
    rate_limited: 'Too many attempts. Wait a few minutes, then try again.',
    invalid_code: 'That isn’t a Cupd. code. Ask the customer to open their Cupd. Treats Card.',
    code_expired: 'That code has expired. Ask the customer to refresh it in the Cupd. app.',
    code_already_used: 'That code has just been used. Ask the customer to refresh it.',
    session_expired: 'That scan timed out. Scan the customer again.',
    already_stamped: 'Already stamped for this scan.',
    already_redeemed: 'Already redeemed for this scan.',
    cooldown_active: 'Already stamped recently. Try again later.',
    daily_cap_reached: 'Daily stamp limit reached for this customer.',
    invalid_count: 'That’s more stamps than one visit allows.',
    needs_app_code: 'To redeem, ask the customer to open their code in Cupd. and scan that.',
    approval_pending: 'There’s already a request waiting on this customer’s phone.',
    approval_paused: 'Phone approval is paused for this card after several declines. Ask the customer to open their code in Cupd.',
    approval_declined: 'The customer declined on their phone. Nothing was redeemed.',
    request_expired: 'The request ran out of time. Nothing was redeemed.',
    already_answered: 'That request has already been answered.',
    practice_use_app_code: 'Practice cards redeem with a practice code, not phone approval.',
    insufficient_stamps: 'Not enough stamps for that.',
    reward_not_found: 'That reward isn’t available any more.',
    reason_required: 'Add a short reason (at least 3 characters).',
    not_reversible: 'This entry can’t be reversed.',
    already_reversed: 'This entry has already been reversed.',
    too_old: 'This entry is too old to reverse from your account.',
    invalid_role: 'Choose a valid role.',
    invalid_email: 'Enter an email address like name@example.com.',
    cannot_invite_self: 'You’re already on the team.',
    already_member: 'That person is already on the team or invited.',
    invalid_colour: 'Use colours in #RRGGBB format.',
    invalid_logo: 'Use a PNG, JPEG or WebP logo under 200 KB.',
    already_subscribed: 'Treats is already on for this location.',
    checkout_confirming: 'We’re still confirming the last payment for this location. Give it a moment.',
    session_closed: 'This checkout has finished. Start again from Billing.',
    card_declined: 'Your card was declined. Nothing was charged. Try another card.',
    insufficient_funds: 'Your card has insufficient funds. Nothing was charged.',
    test_card_only: 'This is test mode: use the test card 4242 4242 4242 4242.',
    checkout_disabled: 'Cupd. Treats isn’t open for sign-up yet. Join the waiting list and we’ll tell you first.',
    nothing_to_publish: 'There are no unpublished changes.',
    tagline_too_long: 'Keep the short description under 80 characters.',
    story_too_long: 'Keep your story under 1,500 characters.',
    invalid_price: 'Prices need to be between £0 and £1,000.',
    invalid_hours: 'Check the opening hours: each closing time needs to be after its opening time.',
    invalid_website: 'Website addresses need to start with https://',
    invalid_instagram: 'Enter your Instagram username, like @yourcafe.',
    invalid_tiktok: 'Enter your TikTok username, like @yourcafe.',
    invalid_phone: 'Enter a phone number using digits, spaces and +.',
    invalid_name: 'Enter your name.',
    weak_password: 'Use at least 8 characters for your password.',
    email_in_use: 'There’s already a Cupd. account with that email. Sign in instead.',
    already_claimed: 'This café has already been claimed. If you run it, email support@cupd.co.uk and we’ll help.',
    claim_exists: 'You’ve already sent a claim for this café. You can check its status below.',
    invalid_business_name: 'Enter your business name (2 to 80 characters).',
    confirm_required: 'Please confirm that you own or manage this café.',
    claim_not_approved: 'This café claim is still being checked.',
    code_ambiguous: 'Two codes match those digits. Ask the customer to show the QR code instead.',
    cannot_scan_own_code: 'You can’t stamp your own card. Ask a colleague to scan it.',
    customer_not_enabled: 'This customer isn’t in the test group yet. Loyalty is only open to test accounts for now.',
    pass_revoked: 'That Wallet pass has been replaced. Ask the customer to open the Cupd. app.',
    pass_wrong_business: 'That pass can’t be used here.',
    eligible_purchases_too_long: 'Keep eligible purchases under 300 characters.',
    invalid_filter: 'That filter isn’t available.',
    invalid_search: 'Search with 60 characters or fewer.',
    invalid_cursor: 'The list changed. Start again from the first page.',
    invalid_range: 'Choose a shorter date range.',
    session_not_found: 'That scan timed out. Scan the customer again.',
    not_authenticated: 'Please sign in again.',
  };

  function wrap(fn) {
    return function () {
      var args = arguments;
      if (!backend) return Promise.resolve({ ok: false, code: 'not_configured' });
      return readyPromise.then(function () {
        if (mode === 'fixtures' || mode === 'demo') {
          var f = window.CupdBizFixtures.api.dev.takeFail();
          var delay = 120 + Math.random() * 220;
          return new Promise(function (res) { setTimeout(res, delay); }).then(function () {
            if (f === 'network') return { ok: false, code: 'network' };
            if (f === 'server') return { ok: false, code: 'server_error' };
            return window.CupdBizFixtures.pull().then(function () {
              var r = fn.apply(null, args);
              return Promise.resolve(r).then(function (res) { return window.CupdBizFixtures.push().then(function () { return res; }); });
            });
          });
        }
        return Promise.resolve(fn.apply(null, args)).catch(function () { return { ok: false, code: 'network' }; });
      });
    };
  }

  var S = { mode: mode, isDevHost: isDevHost, message: function (code) { return MESSAGES[code] || MESSAGES.server_error; } };
  ['signIn', 'signOut', 'session', 'me', 'scan', 'addStamps', 'redeem', 'reverse', 'ledger', 'recentActivity', 'auditEntries', 'stats',
    'customers', 'customerHistory', 'programme', 'saveProgramme', 'saveBrand', 'staff', 'invite', 'updateMember', 'revokeMember',
    'billing', 'createCheckout', 'checkoutSession', 'payCheckout', 'checkoutStatus', 'setCancel', 'updateCard', 'openPortal',
    'profile', 'saveProfile', 'publishProfile', 'discardProfileDraft', 'markPreviewSeen', 'checklist', 'insights',
    'searchCafes', 'cafe', 'signUp', 'submitClaim', 'myClaims', 'onboarding', 'saveOnboarding', 'joinCode', 'issuePracticeCode', 'resetPracticeCard', 'regenerateJoinCode',
    'requestApproval', 'approvalStatus', 'completeApproval', 'setWalletApproval', 'redemptionReports'].forEach(function (op) {
    S[op] = wrap(function () {
      var f = backend[op];
      return f ? f.apply(backend, arguments) : { ok: false, code: 'not_configured' };
    });
  });
  /* A fresh idempotency key per action. Reused when the same action is retried. */
  S.newKey = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16); crypto.getRandomValues(b); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  };
  /* The countertop enrolment link. Format proposed to the app session; not live. */
  S.joinUrl = function (code) { return 'https://cupd.co.uk/j/' + code; };
  S.dev = mode === 'fixtures' || mode === 'demo' ? window.CupdBizFixtures.api.dev : null;
  S.demo = mode === 'demo';
  S.exitDemo = function () { try { sessionStorage.removeItem('cupd-demo'); sessionStorage.removeItem('cupd-demo-db-v4'); sessionStorage.removeItem('cupd-biz-dev-session'); } catch (e) {} location.href = '/cafes/demo/'; };
  S.ready = function () { return readyPromise; };

  window.CupdBizService = S;
})();
