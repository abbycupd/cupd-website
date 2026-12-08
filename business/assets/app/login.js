/* Sign in through the service layer. On development hosts it lists the
   FICTIONAL demo accounts; the real backend uses Supabase Auth. */
(function () {
  'use strict';
  var S = window.CupdBizService;
  var $ = function (id) { return document.getElementById(id); };
  var DEMO = [
    ['owner@example.com', 'owner · Halfway Coffee, 2 locations'],
    ['manager@example.com', 'manager · Quay Road only'],
    ['barista@example.com', 'barista · three cafés'],
    ['fern@example.com', 'owner · Little Fern'],
    ['new@example.com', 'new owner · claim approved'],
  ];

  function next() {
    var n = new URLSearchParams(location.search).get('next') || '';
    // only paths inside /business/, never another site
    return /^\/business\/[A-Za-z0-9/_\-?=&.%]*$/.test(n) && n.indexOf('//') === -1 ? n : null;
  }
  function land(me) {
    var n = next();
    if (n) return location.replace(n);
    if (!me.businesses.length) return location.replace('/business/app/onboarding/');
    var dash = me.businesses.some(function (b) { return b.permissions.indexOf('dashboard') !== -1; });
    location.replace(dash ? '/business/app/' : '/business/scan/');
  }
  function err(msg) { var e = $('lg-err'); e.textContent = msg; e.hidden = !msg; }

  function init() {
    if (new URLSearchParams(location.search).get('signed-out')) $('lg-out').hidden = false;
    if (S.mode === 'unavailable') {
      err('Cupd. Business isn’t open yet.');
      Array.prototype.forEach.call(document.querySelectorAll('#lg-form input, #lg-form button'), function (x) { x.disabled = true; });
      return;
    }
    S.ready().then(function () { return S.session(); }).then(function (s) {
      if (s.ok && s.user) S.me().then(function (me) { if (me.ok) land(me); });
    });
    if (S.mode === 'fixtures') {
      var d = $('lg-demo');
      d.hidden = false;
      d.innerHTML = '<strong>development accounts</strong><span class="muted">Fictional people and cafés. Password: cupd-demo</span>';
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
      var go = $('lg-go'); go.disabled = true; go.textContent = 'signing in…';
      S.signIn(email, pw).then(function (r) {
        if (!r.ok) { go.disabled = false; go.textContent = 'sign in'; return err(S.message(r.code)); }
        return S.me().then(function (me) {
          if (!me.ok) { go.disabled = false; go.textContent = 'sign in'; return err(S.message(me.code)); }
          land(me);
        });
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
