/* Cupd. Treats early access: unsubscribe.
   The email link is /treats/unsubscribe/#t=<64 hex characters>. The token is
   in the fragment, so it never reaches any server log, and it is removed from
   the address bar before anything else happens. Nothing is sent until the
   person taps Unsubscribe, so mail scanners that open links can't
   unsubscribe anyone. The server answers the same whether or not the token
   existed. Same modes as the form: supabase / mock (development hosts only). */
(function () {
  'use strict';
  var cfg = window.CUPD_TREATS_EARLY_ACCESS || {}, conn = window.CUPD_TREATS_WAITLIST || {};
  var m = /(?:^|[#&])t=([0-9a-fA-F]{64})(?:&|$)/.exec(location.hash || '');
  var token = m ? m[1].toLowerCase() : null;
  if (location.hash && history.replaceState) history.replaceState(null, '', location.pathname);

  var host = location.hostname;
  var isDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) || /\.local$/.test(host) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  var mode = cfg.enabled && conn.supabaseUrl && conn.anonKey ? 'supabase' : isDev ? 'mock' : null;

  function show(k) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-un-state]'), function (el) { el.hidden = el.getAttribute('data-un-state') !== k; });
  }
  if (!token || !mode) return show('nolink');
  show('ask');

  var MESSAGES = {
    network: 'We couldn’t reach our server, so you haven’t been unsubscribed yet. Check your connection and try again.',
    server: 'Something went wrong on our side, so you haven’t been unsubscribed yet. Please try again, or email support@cupd.co.uk.',
    rate_limited: 'We’ve had a lot of requests from your connection. Please try again in a little while, or email support@cupd.co.uk.',
    invalid: 'This unsubscribe link isn’t complete. Use the link from the email again, or email support@cupd.co.uk and we’ll remove you.',
  };
  function send() {
    if (mode === 'mock') {
      var sim = new URLSearchParams(location.search).get('simulate');
      return new Promise(function (r) { setTimeout(r, 600); }).then(function () { return sim ? { ok: false, code: sim } : { ok: true }; });
    }
    var ctrl = 'AbortController' in window ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
    return fetch(conn.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/treats_early_access_unsubscribe', {
      method: 'POST',
      headers: { apikey: conn.anonKey, Authorization: 'Bearer ' + conn.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_token: token }),
      credentials: 'omit', referrerPolicy: 'no-referrer',
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.ok ? res.json().catch(function () { return { ok: false, code: 'server' }; }) : { ok: false, code: 'server' };
    }, function () { if (timer) clearTimeout(timer); return { ok: false, code: 'network' }; });
  }
  var busy = false;
  function go() {
    if (busy) return; busy = true;
    show('busy');
    send().then(function (r) {
      busy = false;
      if (r && r.ok) { show('done'); document.querySelector('[data-un-state="done"]').focus(); return; }
      document.querySelector('[data-un-msg]').textContent = MESSAGES[r && r.code] || MESSAGES.server;
      show('error');
      document.getElementById('un-retry').hidden = r && r.code === 'invalid';
    });
  }
  document.getElementById('un-go').addEventListener('click', go);
  document.getElementById('un-retry').addEventListener('click', go);
})();
