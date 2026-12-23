/* ==========================================================================
   Cupd. for cafés: account pages
     /cafes/invite/   accept or decline a team invitation (contract §5)
     /cafes/confirm/  where the email-confirmation link lands (§15)
     /cafes/reset/    request a password reset, then set a new password
   Uses the shared service layer. In the private preview the "emails" are
   links shown on screen; nothing is sent.
   ========================================================================== */
(function () {
  'use strict';
  var S = window.CupdBizService, N = window.CupdNext;
  var box = document.querySelector('[data-account]');
  if (!box) return;
  var page = box.getAttribute('data-account');
  var TOKEN = 'cupd.invite_token';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(s) { return box.querySelector(s); }
  function alert(msg, kind) { return '<div class="cf-alert' + (kind ? ' is-' + kind : '') + '" role="' + (kind === 'error' ? 'alert' : 'status') + '">' + msg + '</div>'; }
  function busy(b, on) { if (b) { b.disabled = on; if (on) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); } }
  var ROLE = { owner: 'Owner', editor: 'Editor', barista: 'Treats Staff' };
  var ROLE_WHAT = { owner: 'manage everything for the café, including the team and billing', editor: 'edit the café profile, photos and menu, and see insights', barista: 'use the Treats scanner at the counter' };
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  if (!S || S.mode === 'unavailable') {
    box.innerHTML = alert('<p><strong>This isn’t open on the website yet.</strong></p><p>Need help with your account? Email <a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>.</p>');
    return;
  }
  var note = document.querySelector('[data-mode-note]');
  if (note && S.mode === 'fixtures') note.innerHTML = '<p class="cf-demo-flag">Private preview · fictional accounts · no emails are sent</p>';

  /* A sign-in / create-account form, for the invite page. */
  function accountForms(intro, onIn) {
    box.innerHTML = intro +
      '<div data-oauth></div><div class="cl-switch" role="tablist" aria-label="Account"><button type="button" role="tab" aria-selected="true" data-acc="in">I have an account</button><button type="button" role="tab" aria-selected="false" data-acc="up">Create an account</button></div>' +
      '<form data-in novalidate><div class="field"><label for="a-em">Email</label><input type="email" id="a-em" autocomplete="email"></div><div class="field"><label for="a-pw">Password</label><input type="password" id="a-pw" autocomplete="current-password"></div><div data-err></div>' +
        '<button class="btn" type="submit">Sign in <span class="arrow" aria-hidden="true">→</span></button><p class="cl-small"><a href="/cafes/reset/">Forgotten your password?</a></p></form>' +
      '<form data-up novalidate hidden><div class="field"><label for="u-nm">Your name</label><input type="text" id="u-nm" autocomplete="name" maxlength="60"></div>' +
        '<div class="field"><label for="u-un">Username</label><input type="text" id="u-un" autocomplete="username" maxlength="20" autocapitalize="none" spellcheck="false"><span class="hint">3 to 20 characters: lowercase letters, numbers, dots and underscores. Your team sees you by this name.</span></div><div class="field"><label for="u-em">Email</label><input type="email" id="u-em" autocomplete="email"><span class="hint">Use the address the invitation was sent to.</span></div>' +
        '<div class="field"><label for="u-pw">Password</label><input type="password" id="u-pw" autocomplete="new-password"><span class="hint">At least 8 characters.</span></div><div data-err></div>' +
        '<button class="btn" type="submit">Create my Cupd. account <span class="arrow" aria-hidden="true">→</span></button><p class="cl-small">By creating an account you agree to the <a href="/terms.html">terms</a> and <a href="/privacy.html">privacy notice</a>.</p></form>';
    if (window.CupdOAuth) window.CupdOAuth.render($('[data-oauth]'), '/cafes/invite/');
    Array.prototype.forEach.call(box.querySelectorAll('[data-acc]'), function (b) {
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(box.querySelectorAll('[data-acc]'), function (x) { x.setAttribute('aria-selected', String(x === b)); });
        $('[data-in]').hidden = b.getAttribute('data-acc') !== 'in'; $('[data-up]').hidden = b.getAttribute('data-acc') !== 'up';
      });
    });
    $('[data-in]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.currentTarget, btn = f.querySelector('button'), em = $('#a-em').value.trim();
      busy(btn, true);
      S.signIn(em, $('#a-pw').value).then(function (r) {
        busy(btn, false);
        if (r.ok) return onIn();
        f.querySelector('[data-err]').innerHTML = alert('<p>' + esc(S.message(r.code)) + '</p>' + (r.code === 'email_not_confirmed' && S.dev ? '<p><a href="' + esc(S.dev.confirmLink(em)) + '">Open the confirmation email (preview)</a></p>' : ''), 'error');
      });
    });
    $('[data-up]').addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.currentTarget, btn = f.querySelector('button'), err = f.querySelector('[data-err]');
      var nm = $('#u-nm').value.trim(), un = $('#u-un').value.trim().toLowerCase(), em = $('#u-em').value.trim(), pw = $('#u-pw').value;
      if (nm.length < 2) { err.innerHTML = alert('<p>' + esc(S.message('invalid_name')) + '</p>', 'error'); return; }
      if (!/^[a-z0-9._]{3,20}$/.test(un)) { err.innerHTML = alert('<p>' + esc(S.message('invalid_username')) + '</p>', 'error'); return; }
      if (!EMAIL.test(em)) { err.innerHTML = alert('<p>' + esc(S.message('invalid_email')) + '</p>', 'error'); return; }
      if (pw.length < 8) { err.innerHTML = alert('<p>' + esc(S.message('weak_password')) + '</p>', 'error'); return; }
      busy(btn, true);
      N.remember(location.pathname);
      S.signUp(nm, em, pw, un).then(function (r) {
        busy(btn, false);
        if (!r.ok) { err.innerHTML = alert('<p>' + esc(S.message(r.code)) + '</p>', 'error'); return; }
        box.innerHTML = alert('<p><strong>Check your email.</strong></p><p>We’ve sent a link to <strong>' + esc(r.email) + '</strong>. Open it in this browser to confirm your address, then you’ll come back here to accept the invitation. If it opens somewhere else, sign in and you’ll find the invitation under My cafés.</p>' +
          (S.dev ? '<p><a class="btn btn-small" href="' + esc(S.dev.confirmLink(r.email)) + '">Open the confirmation email (preview)</a></p>' : ''));
      });
    });
  }

  /* --------------------------------------------------------------- invite */
  function invite() {
    var token = null;
    try { token = sessionStorage.getItem(TOKEN); } catch (e) {}
    if (!token) {
      box.innerHTML = alert('<p><strong>We couldn’t find an invitation.</strong></p><p>Open the link in your invitation email again. If you’ve already accepted, your café is under <a href="/business/app/cafes/">My cafés</a>.</p>');
      return;
    }
    S.session().then(function (s) {
      if (!s.ok || !s.user) {
        return accountForms('<p class="cl-p">You’ve been invited to help run a café on Cupd. Sign in first, or create a Cupd. account with the email address the invitation was sent to.</p>', invite);
      }
      S.invitationPreview(token).then(function (r) {
        if (!r.ok) return showProblem(r.code, s.user);
        box.innerHTML = '<div class="ac-card"><p class="cl-chosen-k">Invitation</p><h2 class="cl-h">' + esc(r.cafe_name) + '</h2>' +
          '<p class="cl-p">You’ve been invited as <strong>' + esc(ROLE[r.role] || r.role) + '</strong>: you’ll be able to ' + esc(ROLE_WHAT[r.role] || 'help') + '.</p>' +
          '<dl class="ac-facts"><dt>Sent to</dt><dd>' + esc(r.email_masked) + '</dd><dt>Signed in as</dt><dd>' + esc(s.user.email) + '</dd><dt>Expires</dt><dd>' + esc(new Date(r.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })) + '</dd></dl>' +
          '<div data-err></div><div class="cl-actions"><button type="button" class="btn" data-yes>Accept and join <span class="arrow" aria-hidden="true">→</span></button><button type="button" class="btn btn-ghost" data-no>Decline</button></div></div>';
        $('[data-yes]').addEventListener('click', function () {
          var b = this; busy(b, true);
          S.invitationAccept(token).then(function (x) {
            busy(b, false);
            if (!x.ok) return showProblem(x.code, s.user);
            try { sessionStorage.removeItem(TOKEN); localStorage.setItem('cupd-biz-business', x.business_id); } catch (e) {}
            box.innerHTML = alert('<p><strong>You’re on the team at ' + esc(r.cafe_name) + '.</strong></p><p><a class="btn btn-small" href="' + (r.role === 'barista' ? '/business/scan/' : '/business/app/') + '">' + (r.role === 'barista' ? 'Open the Treats scanner' : 'Open the dashboard') + ' <span class="arrow" aria-hidden="true">→</span></a></p>');
          });
        });
        $('[data-no]').addEventListener('click', function () {
          var b = this; busy(b, true);
          S.invitationDecline(token).then(function (x) {
            busy(b, false);
            if (!x.ok) return showProblem(x.code, s.user);
            try { sessionStorage.removeItem(TOKEN); } catch (e) {}
            box.innerHTML = alert('<p><strong>Invitation declined.</strong> We won’t add you to ' + esc(r.cafe_name) + '. If that was a mistake, ask them to invite you again.</p>');
          });
        });
      });
    });
  }
  function showProblem(code, user) {
    var extra = '';
    if (code === 'email_mismatch') {
      /* Contract v2.5.0: people who signed in with Apple and chose Hide My
         Email have a relay address on their account, so an invitation to
         their real address doesn't match. */
      var relay = /@privaterelay\.appleid\.com$/i.test(user.email || '');
      extra = '<p>You’re signed in as <strong>' + esc(user.email) + '</strong>.' + (relay ? ' That’s a private address from Sign in with Apple (Hide My Email).' : '') + '</p>' +
        '<p>There are two ways to fix this:</p><ol class="ac-fix">' +
        '<li><strong>Ask the café to invite the address above.</strong> You’ll find it in the Cupd. app under Settings. The owner can cancel this invitation and send a new one.</li>' +
        '<li><strong>Change your Cupd. account email</strong> to the address this invitation was sent to. We’ll email a link to that address and another to the address you use now' + (relay ? ' (it reaches your Apple ID email through Apple’s relay)' : '') + '. Open both, then come back to this invitation and accept it.' +
          '<form class="ac-fix-form" data-ce novalidate><label for="ce-em">new email address</label><input type="email" id="ce-em" autocomplete="email" maxlength="254" required>' +
          '<button type="submit" class="btn btn-small">Send the link</button><div data-ce-msg role="status"></div></form></li></ol>' +
        '<p><button type="button" class="btn btn-small btn-ghost" data-out>Sign out and use another account</button></p>';
    }
    if (code === 'email_unverified' && S.dev) extra = '<p><a class="btn btn-small" href="' + esc(S.dev.confirmLink(user.email)) + '">Open the confirmation email (preview)</a></p>';
    if (code === 'invalid_or_expired') { try { sessionStorage.removeItem(TOKEN); } catch (e) {} }
    box.innerHTML = alert('<p>' + esc(S.message(code)) + '</p>' + extra, code === 'rate_limited' ? '' : 'error');
    var o = $('[data-out]');
    if (o) o.addEventListener('click', function () { S.signOut().then(invite); });
    var ce = $('[data-ce]');
    if (ce) ce.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = $('#ce-em').value.trim(), msg = $('[data-ce-msg]'), btn = $('button', ce);
      if (!EMAIL.test(em)) { msg.innerHTML = alert('<p>' + esc(S.message('invalid_email')) + '</p>', 'error'); return; }
      busy(btn, true);
      N.remember('/cafes/invite/');
      S.changeEmail(em).then(function (r) {
        busy(btn, false);
        if (!r.ok) { msg.innerHTML = alert('<p>' + esc(S.message(r.code)) + '</p>', 'error'); return; }
        msg.innerHTML = alert('<p><strong>Check both inboxes.</strong> We’ve sent one link to <strong>' + esc(r.email) + '</strong> and one to <strong>' + esc(user.email) + '</strong>. Your account email changes once you’ve opened both; then accept the invitation.</p>' +
          (S.dev ? '<p><a class="btn btn-small" data-dev-cur href="' + esc(S.dev.emailChangeLink(user.id, 'current')) + '">Open the email to your current address (preview)</a> ' +
            '<a class="btn btn-small" data-dev-new href="' + esc(S.dev.emailChangeLink(user.id, 'new')) + '">Open the email to the new address (preview)</a></p>' : ''), 'ok');
      });
    });
    if (code === 'email_unverified') N.remember('/cafes/invite/');
  }

  /* -------------------------------------------------------------- confirm */
  function confirm() {
    /* Handles signup and email_change confirmations (contract v2.5.1).
       With Supabase "Secure email change", the first of the two links
       comes back with only a message ("…confirm link sent to the other
       email"); the second brings type=email_change and the session. */
    var hash = location.hash, q = new URLSearchParams((hash.charAt(0) === '#' ? hash.slice(1) : hash) + '&' + location.search.slice(1));
    var m = /dev_confirm=([A-Za-z0-9_-]+)/.exec(hash), mc = /dev_email_change=([A-Za-z0-9_-]+)\.(current|new)/.exec(hash);
    var strip = function () { if (location.hash || location.search) history.replaceState(null, '', location.pathname); };
    var step;
    if (m && S.dev) { strip(); step = S.dev.confirmEmail(decodeURIComponent(m[1])); }
    else if (mc && S.dev) { strip(); step = S.dev.confirmEmailChange(decodeURIComponent(mc[1]), mc[2]); }
    else if (q.get('error') || q.get('error_code')) { strip(); step = Promise.resolve({ ok: false, code: 'invalid_or_expired' }); }
    else if (q.get('message') && !q.get('access_token') && !q.get('code')) { strip(); step = Promise.resolve({ ok: true, partial: true }); }
    else {
      // supabase-js reads the link and starts the session itself: only tidy the address bar once it has.
      var type = q.get('type');
      step = Promise.resolve(S.session()).then(function (s) { strip(); return s.ok && s.user ? { ok: true, email: s.user.email, type: type } : { ok: false, code: 'invalid_or_expired' }; });
    }
    step.then(function (r) {
      if (r.ok && r.partial) {
        box.innerHTML = alert('<p><strong>One more step.</strong> That link worked. We’ve also emailed a link to your other address; open it to finish changing your email.</p>', 'ok');
        return;
      }
      if (!r.ok) {
        box.innerHTML = alert('<p><strong>This link has expired or has already been used.</strong></p><p>Try <a href="/business/login/">signing in</a>. If your email still isn’t confirmed, we’ll offer to send a new link.</p>', 'error');
        return;
      }
      var next = N.take();
      box.innerHTML = alert('<p><strong>' + (r.type === 'email_change' ? 'Your email address is changed.' : 'Your email is confirmed.') + '</strong> Thanks' + (r.email ? ', ' + esc(r.email) : '') + '.</p><p><a class="btn btn-small" href="' + esc(next) + '" data-next>Continue <span class="arrow" aria-hidden="true">→</span></a></p>', 'ok');
      setTimeout(function () { location.replace(next); }, 1800);
    });
  }

  /* ---------------------------------------------------------------- reset */
  function reset() {
    var m = /dev_recovery=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (location.hash) history.replaceState(null, '', location.pathname);
    if (m && S.dev) return S.dev.startRecovery(decodeURIComponent(m[1])).then(function (r) { if (r.ok) newPassword(); else requestForm(true); });
    requestForm(false);
  }
  function requestForm(expired) {
    box.innerHTML = (expired ? alert('<p>That reset link has expired. Ask for a new one below.</p>', 'error') : '') +
      '<form data-req novalidate><div class="field"><label for="r-em">Email</label><input type="email" id="r-em" autocomplete="email"></div><div data-err></div>' +
      '<button class="btn" type="submit">Email me a reset link <span class="arrow" aria-hidden="true">→</span></button><p class="cl-small"><a href="/business/login/">Back to sign in</a></p></form>';
    $('[data-req]').addEventListener('submit', function (e) {
      e.preventDefault();
      var em = $('#r-em').value.trim(), btn = e.currentTarget.querySelector('button');
      if (!EMAIL.test(em)) { $('[data-err]').innerHTML = alert('<p>' + esc(S.message('invalid_email')) + '</p>', 'error'); return; }
      busy(btn, true);
      S.requestPasswordReset(em).then(function (r) {
        busy(btn, false);
        if (!r.ok) { $('[data-err]').innerHTML = alert('<p>' + esc(S.message(r.code)) + '</p>', 'error'); return; }
        var link = S.dev ? S.dev.recoveryLink(em) : null;
        box.innerHTML = alert('<p><strong>Check your email.</strong></p><p>If there’s a Cupd. account for ' + esc(em) + ', we’ve sent a link to reset its password. It works for one hour.</p>' +
          (link ? '<p><a class="btn btn-small" href="' + esc(link) + '">Open the reset email (preview)</a></p>' : S.dev ? '<p class="cl-small">Preview: there’s no account with that email, so no link was made.</p>' : ''));
      });
    });
  }
  function newPassword() {
    box.innerHTML = '<form data-new novalidate><div class="field"><label for="n-pw">New password</label><input type="password" id="n-pw" autocomplete="new-password"><span class="hint">At least 8 characters.</span></div>' +
      '<div class="field"><label for="n-pw2">Type it again</label><input type="password" id="n-pw2" autocomplete="new-password"></div><div data-err></div>' +
      '<button class="btn" type="submit">Save new password <span class="arrow" aria-hidden="true">→</span></button></form>';
    $('#n-pw').focus();
    $('[data-new]').addEventListener('submit', function (e) {
      e.preventDefault();
      var a = $('#n-pw').value, b = $('#n-pw2').value, btn = e.currentTarget.querySelector('button');
      if (a.length < 8) { $('[data-err]').innerHTML = alert('<p>' + esc(S.message('weak_password')) + '</p>', 'error'); return; }
      if (a !== b) { $('[data-err]').innerHTML = alert('<p>The two passwords don’t match.</p>', 'error'); return; }
      busy(btn, true);
      S.updatePassword(a).then(function (r) {
        busy(btn, false);
        if (!r.ok) { $('[data-err]').innerHTML = alert('<p>' + esc(S.message(r.code)) + '</p>', 'error'); return; }
        box.innerHTML = alert('<p><strong>Your password has been changed.</strong> Use it in the Cupd. app too.</p><p><a class="btn btn-small" href="' + esc(N.take()) + '">Continue <span class="arrow" aria-hidden="true">→</span></a></p>', 'ok');
      });
    });
  }

  // A link to this same page (a preview email link) only changes the hash: start again with it.
  if (page !== 'invite') window.addEventListener('hashchange', function () { if (location.hash) location.reload(); });
  S.ready().then(function () { ({ invite: invite, confirm: confirm, reset: reset })[page](); });
})();
