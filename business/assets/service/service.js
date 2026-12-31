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
  var wantSupabase = cfg.backend === 'supabase' && (!isDevHost() || cfg.devHosts === 'supabase');
  var mode = window.CupdBizDemo ? 'demo' : wantSupabase ? 'supabase' : (isDevHost() ? 'fixtures' : 'unavailable');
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
    not_authenticated: 'Please sign in again.',
    invalid_credentials: 'That email and password don’t match a Cupd. account.',
    email_not_confirmed: 'Confirm your email first. We sent a link when you signed up.',
    feature_unavailable: 'Café management isn’t switched on for this account yet.',
    not_configured: 'Café management isn’t open yet.',
    not_available: 'That isn’t switched on for this café yet.',
    invalid_design: 'Check the card design: one of the choices isn’t allowed.',
    low_contrast: 'Those colours are too close together to read. Choose a lighter or darker colour.',
    no_active_program: 'Save the programme first, then the card design.',
    oauth_failed: 'Sign in with Apple or Google didn’t finish. Try again, or use your email and password.',
    editor_limit: 'A café can have two Editors, counting open invitations. Remove an Editor or cancel an invitation first.',
    owner_limit: 'A café can have up to three Owners, counting open invitations. Remove an Owner or cancel an invitation first.',
    network: 'You’re offline or the connection dropped. Nothing was saved. Try again.',
    network_error: 'You’re offline or the connection dropped. Nothing was saved. Try again.',
    server_error: 'Something went wrong on our side. Nothing was saved. Try again.',
    forbidden: 'Your role doesn’t include this. An owner of the café can help.',
    not_found: 'We couldn’t find that.',
    rate_limited: 'Too many attempts. Wait a few minutes, then try again.',
    invalid_range: 'Choose a date range of a year or less.',
    invalid_search: 'Search with 60 characters or fewer.',
    invalid_cursor: 'The list changed. Start again from the first page.',
    invalid_filter: 'That filter isn’t available.',

    /* Treats at the counter */
    not_entitled: 'Cupd. Treats isn’t on for this café. An owner can start it from Billing.',
    treats_paused: 'Treats has ended here, so no new stamps or members. Rewards already earned can still be redeemed until the redemption period ends.',
    honour_period_ended: 'Treats has ended at this café and the redemption period is over. Customers keep their stamps if Treats starts again.',
    no_active_program: 'This café hasn’t set up its Treats card yet.',
    program_inactive: 'The Treats card is paused. An owner can switch it back on.',
    invalid_code: 'That isn’t a Cupd. code. Ask the customer to open their Cupd. Treats Card.',
    code_expired: 'That code has expired. Ask the customer to refresh it in the Cupd. app.',
    code_already_used: 'That code has just been used. Ask the customer to refresh it.',
    code_ambiguous: 'Two codes match those digits. Ask the customer to show the QR code instead.',
    session_expired: 'That scan timed out. Scan the customer again.',
    session_not_found: 'That scan timed out. Scan the customer again.',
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
    cannot_scan_own_code: 'That’s your own code. Team members can’t stamp their own card; ask a customer to show theirs.',
    cannot_scan_team_member: 'That code belongs to someone on this café’s team. Team members can’t collect stamps here; ask a customer to show theirs.',
    staff_cannot_join: 'That code belongs to someone on this café’s team. Team members can’t collect stamps here; ask a customer to show theirs.',
    customer_not_enabled: 'This customer isn’t in the test group yet.',
    /* The universal Cupd. code, and asking the customer on their phone */
    universal_unavailable: 'This scanner can’t read that code yet. Ask the customer for the 8-digit code under the QR in Cupd.',
    join_requested: 'This customer is new here. They need to tap “join” on their phone first.',
    join_declined: 'The customer chose not to join. Nothing was saved.',
    treat_declined: 'The customer said no on their phone. Nothing was used.',
    prompt_expired: 'The customer didn’t answer in time. Nothing was saved. Scan them again to ask again.',
    prompt_cancelled: 'That question was replaced or withdrawn. Nothing was saved. Scan the customer again.',
    pass_revoked: 'That Wallet pass has been replaced. Ask the customer to open the Cupd. app.',
    pass_wrong_business: 'That pass can’t be used here.',
    invalid_card_ref: 'Card references are 6 letters and numbers, like K7Q2MX.',
    invalid_idempotency_key: 'Something went wrong on our side. Nothing was saved. Try again.',

    /* Treats card settings */
    invalid_colour: 'Use colours in #RRGGBB format.',
    invalid_logo: 'Use a PNG, JPEG or WebP logo under 200 KB.',
    eligible_purchases_too_long: 'Keep eligible purchases under 300 characters.',
    terms_too_long: 'Keep the terms shorter.',
    invalid_stamps_required: 'Choose between 3 and 20 stamps for a full card.',
    invalid_stamps_cost: 'Each reward needs to cost between 1 stamp and a full card.',
    invalid_reward_name: 'Give each reward a name of up to 40 characters.',
    reward_required: 'Add at least one reward.',
    too_many_rewards: 'Keep it to five rewards or fewer.',
    invalid_cooldown: 'Choose a gap between stamps from the list.',
    invalid_daily_cap: 'Choose a daily limit from the list.',
    invalid_max_stamps_per_visit: 'Choose how many stamps one visit can give.',
    invalid_status: 'Choose on or paused.',

    /* Team */
    invalid_role: 'Choose Owner, Editor or Treats staff.',
    invalid_email: 'Enter an email address like name@example.com.',
    already_member: 'That person is already on the team.',
    already_invited: 'That email already has an invitation waiting. You can resend it from the list.',
    last_owner: 'Every café needs at least one owner. Make someone else an owner first.',
    cannot_change_self: 'You can’t change your own role. Ask another owner.',
    invalid_or_expired: 'This invitation link has expired or was cancelled. Ask the café to send a new one.',
    email_mismatch: 'This invitation was sent to a different email address from the one on your Cupd. account.',
    email_unverified: 'Confirm your email address first, then open the invitation again.',

    /* Billing */
    already_subscribed: 'Treats is already on for this café. It can take a few minutes to show here; reload shortly.',
    invalid_request: 'That didn’t go through. Reload the page and try again.',
    billing_unavailable: 'Billing isn’t available right now. Nothing was charged. Try again later.',
    no_subscription: 'There’s no subscription to manage for this café yet.',
    checkout_confirming: 'We’re still confirming the last payment for this café. Give it a moment.',
    session_closed: 'This checkout has finished. Start again from Billing.',
    card_declined: 'Your card was declined. Nothing was charged. Try another card.',
    insufficient_funds: 'Your card has insufficient funds. Nothing was charged.',
    test_card_only: 'This is test mode: use the test card 4242 4242 4242 4242.',
    checkout_disabled: 'Cupd. Treats sign-up isn’t open yet.',

    /* Café profile and media */
    version_conflict: 'Someone else saved changes while you were editing. Reload to see them, then make your change again.',
    invalid_field: 'That part of the profile can’t be changed here.',
    invalid_description: 'Keep the short description to 600 characters.',
    invalid_story: 'Keep your story to 2,000 characters.',
    invalid_website_url: 'Website addresses need to start with https:// (200 characters at most).',
    invalid_socials: 'Social handles use letters, numbers, dots and underscores, up to 30 characters, without the @.',
    invalid_contact_email: 'Enter an email address like hello@yourcafe.co.uk.',
    invalid_contact_phone: 'Enter a UK phone number, like 028 9000 0000 or +44 28 9000 0000.',
    invalid_coffee: 'Check the coffee section: every roaster and bean needs a name, and links need https://.',
    invalid_dietary_options: 'Choose dietary options from the list.',
    invalid_amenities: 'Choose amenities from the list.',
    invalid_opening_hours: 'Check the opening hours: each day needs an opening and a closing time, and they can’t be the same.',
    invalid_kind: 'That type of upload isn’t supported.',
    invalid_mime: 'Photos need to be JPEG, PNG or WebP. Menus can also be PDFs.',
    too_large: 'That file is too big. Photos can be up to 5 MB and PDFs up to 10 MB.',
    quota_reached: 'You’ve reached the limit: 24 gallery photos and 10 menu files. Remove one to add another.',
    upload_not_allowed: 'The upload took too long. Try again.',
    invalid_caption: 'Keep captions to 140 characters.',

    /* Accounts and claims */
    invalid_name: 'Enter your name.',
    weak_password: 'Use at least 8 characters for your password.',
    email_in_use: 'There’s already a Cupd. account with that email. Sign in instead.',
    invalid_business_name: 'Enter your business name (2 to 120 characters).',
    invalid_business_email: 'Enter a business email address like hello@yourcafe.co.uk.',
    note_too_long: 'Keep the note to 1,000 characters.',
    cafe_already_claimed: 'This café has already been claimed. If you run it, email support@cupd.co.uk and we’ll help.',
    claim_already_pending: 'You’ve already sent a claim for this café. We’ll email you when it’s been checked.',
    claim_already_approved: 'This café is already yours. Open it from My cafés.',
    claim_rate_limited: 'You’ve sent several claims today. Try again tomorrow.',
    invalid_query: 'Search with 2 to 60 characters.',
    invalid_username: 'Usernames are 3 to 20 characters: lowercase letters, numbers, dots and underscores.',
    username_taken: 'That username is taken. Try another.',
    claim_not_open: 'You can add evidence while a claim is being checked or when we’ve asked for more information.',
    evidence_limit: 'You can add up to 5 files to a claim.',
    evidence_invalid_mime: 'Evidence files need to be PDF, JPEG or PNG.',
    evidence_too_large: 'Each evidence file can be up to 10 MB.',
    upload_failed: 'The upload didn’t finish. Try again.',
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

  var S = { mode: mode, isDevHost: isDevHost, message: function (code) { return MESSAGES[code] || MESSAGES.server_error; },
    /* a card reference as business_ledger takes it (v2.5.0), or null */
    cardRef: function (v) { var s = String(v == null ? '' : v).trim().toUpperCase().replace(/^#/, ''); return /^[A-Z0-9]{6}$/.test(s) ? s : null; } };
  ['signIn', 'signInWithProvider', 'signOut', 'session', 'me', 'features', 'dismissNotice', 'scan', 'addStamps', 'redeem', 'reverse', 'ledger', 'recentActivity', 'myRecentActivity', 'saveCardDesign', 'auditEntries',
    'stats', 'treatsSummary', 'customerHistory', 'programme', 'saveProgramme', 'joinCode', 'issuePracticeCode',
    'resetPracticeCard', 'regenerateJoinCode', 'requestApproval', 'approvalStatus', 'completeApproval', 'setWalletApproval',
    'scanUniversal', 'universalAddStamps', 'universalRequestRedeem', 'promptStatus', 'promptPush', 'walletNotify',
    'redemptionReports', 'teamList', 'inviteByEmail', 'resendInvitation', 'revokeInvitation', 'setMemberRole', 'removeMember',
    'invitationPreview', 'invitationAccept', 'invitationDecline', 'invitationAcceptMine', 'invitationDeclineMine', 'treatsPlan',
    'treatsStatus', 'treatsCheckout', 'checkoutSession', 'payCheckout', 'treatsPortal', 'portalSetCancel', 'portalUpdateCard',
    'profileGet', 'profileSave', 'profileHistory', 'mediaBegin', 'mediaUpload', 'mediaFinish', 'mediaUpdate', 'mediaRemove',
    'cafePublicProfile', 'cafeInsights', 'cafeSearch', 'signUp', 'requestPasswordReset', 'updatePassword', 'changeEmail', 'submitClaim', 'myClaims',
    'onboarding', 'saveOnboarding', 'isUsernameAvailable', 'claimEvidenceBegin', 'claimEvidenceUpload', 'claimEvidenceFinish', 'claimEvidenceList'].forEach(function (op) {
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
  S.exitDemo = function () { try { sessionStorage.removeItem('cupd-demo'); sessionStorage.removeItem('cupd-demo-db-v6'); sessionStorage.removeItem('cupd-biz-dev-session'); } catch (e) {} location.href = '/cafes/demo/'; };
  S.ready = function () { return readyPromise; };

  /* ------------------------------------------------------------ sign out
     One sign-out for the dashboard and the scanner. It ends the Supabase
     session, forgets this account's cached choices in this browser, and
     leaves with location.replace so the protected page isn't the one Back
     returns to. Local test data (the fixtures db, the demo flag) and the
     camera note are not account data and stay. */
  var KEEP = ['cupd-biz-dev-db-v6', 'cupd-demo', 'cupd-demo-db-v6', 'cupd-biz-camera-ok'];
  var OUT_KEY = 'cupd-biz-signed-out';
  function accountKey(k) {
    if (KEEP.indexOf(k) !== -1 || k === OUT_KEY) return false;
    return /^cupd-biz-|^cupd-ins-|^cupd-treats-returned:|^cupd-preview-seen:|^cupd\.next$|^sb-/.test(k);
  }
  S.clearAccountData = function () {
    [window.localStorage, window.sessionStorage].forEach(function (st) {
      try { for (var i = st.length - 1; i >= 0; i--) { var k = st.key(i); if (k && accountKey(k)) st.removeItem(k); } } catch (e) {}
    });
  };
  S.signedOutUrl = function () { return S.demo ? '/cafes/demo/' : '/business/login/?signed-out=1'; };
  var leaving = false;
  S.signOutAndLeave = function () {
    if (leaving) return; leaving = true;
    var done = false;
    function leave() {
      if (done) return; done = true;
      S.clearAccountData();
      try { localStorage.setItem(OUT_KEY, String(Date.now())); } catch (e) {}
      /* blank the page first, so a back/forward cache copy shows nothing */
      document.documentElement.classList.add('cupd-signed-out');
      if (document.body) document.body.textContent = '';
      location.replace(S.signedOutUrl());
    }
    /* never strand someone on a page if the network hangs */
    setTimeout(leave, 5000);
    Promise.resolve(S.signOut()).then(leave, leave);
  };
  /* For protected pages (dashboard, scanner): if Back/Forward restores the
     page from the browser's cache, or another tab signs out, check the
     session again and leave if it's gone. The page stays hidden until the
     check passes. */
  S.protectPage = function () {
    function recheck() {
      document.documentElement.classList.add('cupd-checking');
      Promise.resolve(S.session()).then(function (s) {
        if (s && s.ok && s.user) { document.documentElement.classList.remove('cupd-checking'); return; }
        if (document.body) document.body.textContent = '';
        location.replace(window.CupdNext ? window.CupdNext.loginUrl(location.pathname + location.search) : '/business/login/');
      }, function () { document.documentElement.classList.remove('cupd-checking'); });
    }
    window.addEventListener('pageshow', function (e) { if (e.persisted) recheck(); });
    window.addEventListener('storage', function (e) { if (e.key === OUT_KEY || (e.key && /^sb-.*auth-token$/.test(e.key) && !e.newValue) || e.key === 'cupd-biz-dev-session') recheck(); });
  };

  window.CupdBizService = S;
})();
