/* ==========================================================================
   "Continue with Apple / Google" on the website
   --------------------------------------------------------------------------
   The same Supabase Auth providers the Cupd. app uses, so people land in
   the same Cupd. account they have in the app. Shown only with the real
   backend (never in fixtures or the demo) and only for the providers listed
   in config.js service.oauth.

   Every provider sign-in returns to /business/login/ (one redirect URL in
   Supabase Auth). The page to come back to waits in sessionStorage through
   CupdNext, exactly as after confirming an email (contract §15). The invite
   page can't be the return address: its first script clears the URL hash,
   which is where Supabase puts the new session.
   ========================================================================== */
(function () {
  'use strict';
  var LABEL = { apple: 'Continue with Apple', google: 'Continue with Google' };

  /* el: an empty element to fill. back: the path to return to afterwards,
     or null to keep whatever is already stored (the login page). */
  function render(el, back) {
    var S = window.CupdBizService, cfg = ((window.CUPD_BUSINESS || {}).service || {}).oauth || [];
    if (!el || !S || S.mode !== 'supabase') return;
    var list = cfg.filter(function (p) { return LABEL[p]; });
    if (!list.length) return;
    el.className = (el.className ? el.className + ' ' : '') + 'oa';
    el.innerHTML = list.map(function (p) { return '<button type="button" class="btn btn-ghost oa-btn" data-oauth-p="' + p + '">' + LABEL[p] + '</button>'; }).join('') +
      '<p class="oa-err" role="alert" hidden></p><p class="oa-or"><span>or use your email</span></p>';
    var err = el.querySelector('.oa-err');
    Array.prototype.forEach.call(el.querySelectorAll('[data-oauth-p]'), function (b) {
      b.addEventListener('click', function () {
        if (back) window.CupdNext.remember(back);
        b.disabled = true; b.setAttribute('aria-busy', 'true'); err.hidden = true;
        Promise.resolve(S.signInWithProvider(b.getAttribute('data-oauth-p'))).then(function (r) {
          if (r && r.ok) return;   // the browser is on its way to Apple or Google
          b.disabled = false; b.removeAttribute('aria-busy');
          err.textContent = S.message(r && r.code); err.hidden = false;
        });
      });
    });
  }

  /* On /business/login/ after coming back: Supabase reports a cancelled or
     failed provider sign-in in the URL. Returns true if it did. */
  function returnedWithError() {
    var q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.replace(/^#/, ''));
    var bad = q.get('error') || h.get('error');
    if (bad) history.replaceState(null, '', location.pathname);
    return !!bad;
  }

  window.CupdOAuth = { render: render, returnedWithError: returnedWithError };
})();
