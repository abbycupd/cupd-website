/* Sign in through the service layer. On development hosts it lists the
   FICTIONAL demo accounts; the real backend uses Supabase Auth. */
(function () {
  'use strict';
  var S = window.CupdBizService;
  var $ = function (id) { return document.getElementById(id); };
  var DEMO = [
    ['owner@example.com', 'Owner · Cupd Café and Cupd Café Quay'],
    ['chris@example.com', 'Second owner · Cupd Café'],
    ['manager@example.com', 'Editor · Cupd Café Quay'],
    ['barista@example.com', 'Treats Staff · three cafés'],
    ['fern@example.com', 'Owner · Little Fern'],
    ['new@example.com', 'No café yet · claims and an invitation'],
  ];

  /* After sign-in: the stored return path (contract §15), else by role. */
  function land(me) {
    var n = window.CupdNext.take();
    if (n !== window.CupdNext.HOME) return location.replace(n);
    if (!me.businesses.length) return location.replace('/business/app/cafes/');
    var dash = me.businesses.some(function (b) { return b.permissions.indexOf('profile.edit') !== -1; });
    location.replace(dash ? '/business/app/' : '/business/scan/');
  }
  function err(msg) { var e = $('lg-err'); e.textContent = msg; e.hidden = !msg; }
  /* Preview only: shows the link the confirmation email would contain. */
  function errHtml(msg, link) {
    err(msg);
    if (!link) return;
    var a = document.createElement('a'); a.href = link; a.textContent = 'Open the confirmation email (preview)';
    var e = $('lg-err'); e.appendChild(document.createTextNode(' ')); e.appendChild(a);
  }

  function init() {
    if (new URLSearchParams(location.search).get('signed-out')) $('lg-out').hidden = false;
    var oauthFailed = window.CupdOAuth && window.CupdOAuth.returnedWithError();
    if (S.mode === 'unavailable') {
      err('Cupd. Business isn’t open yet.');
      Array.prototype.forEach.call(document.querySelectorAll('#lg-form input, #lg-form button'), function (x) { x.disabled = true; });
      return;
    }
    if (oauthFailed) err(S.message('oauth_failed'));
    if (window.CupdOAuth) window.CupdOAuth.render($('lg-oauth'), null);
    S.ready().then(function () { return S.session(); }).then(function (s) {
      if (s.ok && s.user) S.me().then(function (me) { if (me.ok) land(me); });
    });
    if (S.mode === 'fixtures') {
      var d = $('lg-demo');
      d.hidden = false;
      d.innerHTML = '<strong>Preview accounts</strong><span class="muted">Fictional people and cafés. Password: cupd-demo</span>';
      DEMO.forEach(function (a) {
        var b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '<b></b><span></span>';
        b.firstChild.textContent = a[0]; b.lastChild.textContent = a[1];
        b.addEventListener('click', function () { $('lg-email').value = a[0]; $('lg-pw').value = window.CupdBizFixtureSeed.password; $('lg-form').requestSubmit(); });
        d.appendChild(b);
      });
    }
    $('lg-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('lg-email').value.trim(), pw = $('lg-pw').value;
      if (!email || !pw) return err('Enter your email and password.');
      err('');
      var go = $('lg-go'); go.disabled = true; go.textContent = 'Signing in…';
      S.signIn(email, pw).then(function (r) {
        if (!r.ok) {
          go.disabled = false; go.textContent = 'Sign in';
          if (r.code === 'email_not_confirmed' && S.dev) return errHtml(S.message(r.code), S.dev.confirmLink(email));
          return err(S.message(r.code));
        }
        return S.me().then(function (me) {
          if (!me.ok) { go.disabled = false; go.textContent = 'Sign in'; return err(S.message(me.code)); }
          land(me);
        });
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
