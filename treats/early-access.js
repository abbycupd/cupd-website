/* Cupd. Treats: customer early access ("Your usual, rewarded.")
   ---------------------------------------------------------------------------
   Sends the form to one database function, treats_early_access_join(), with
   the public anon key from waitlist-config.js. The function validates,
   records consent, rate-limits and de-duplicates on the server; the checks
   here mirror it so people see mistakes straight away. Separate from the café
   waiting list: different form, function and table.

   Where it can run:
     supabase   when early-access-config.js is enabled and the waiting-list
                config has the project URL and anon key
     mock       on development hosts only (localhost, private network): kept
                in this browser, never sent anywhere. ?simulate=network|server|
                rate_limited|invalid to try the error states.
     (nothing)  anywhere else: the form stays hidden and "opens soon" shows.

   Campaign attribution: utm_source, utm_medium and utm_campaign are read once
   from the address the visitor arrived on, kept in memory only (no cookies or
   storage), sent with the registration, and removed from the address bar
   along with Instagram's and Facebook's click ids, so a shared link doesn't
   carry them on. */
(function () {
  'use strict';

  var cfg = window.CUPD_TREATS_EARLY_ACCESS || {};
  var conn = window.CUPD_TREATS_WAITLIST || {};
  var panel = document.getElementById('early-access');
  if (!panel) return;

  /* ---- attribution: read, tidy, then clean the address bar ---- */
  var campaign = {};
  try {
    var url = new URL(location.href), changed = false;
    ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) {
      var v = String(url.searchParams.get(k) || '').trim().toLowerCase();
      if (/^[a-z0-9_-]{1,40}$/.test(v)) campaign[k] = v;
    });
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id', 'fbclid', 'igshid', 'igsh'].forEach(function (k) {
      if (url.searchParams.has(k)) { url.searchParams.delete(k); changed = true; }
    });
    if (changed && history.replaceState) history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  } catch (e) { /* old browser: no attribution */ }

  var host = location.hostname;
  var isDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) || /\.local$/.test(host) ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  var mode = cfg.enabled && cfg.consentVersion && conn.supabaseUrl && conn.anonKey ? 'supabase' : isDev ? 'mock' : null;
  var form = document.getElementById('ea-form');
  var soon = document.getElementById('ea-soon');
  if (!mode) return;                       // can't save: keep "opens soon"
  form.hidden = false;
  if (soon) soon.hidden = true;

  var done = document.getElementById('ea-done');
  var summary = document.getElementById('ea-summary');
  var submit = document.getElementById('ea-submit');
  var LABEL = submit.textContent;
  var shownAt = Date.now();

  var EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,}$/i;
  var FIELDS = {
    email: { id: 'ea-email', label: 'Email address', max: 254, required: 'Enter your email address.', bad: 'Enter an email address like name@example.com.' },
    town: { id: 'ea-town', label: 'Town or city', max: 80 },
    favourite_cafe: { id: 'ea-cafe', label: 'Favourite café', max: 120 },
    consent: { id: 'ea-consent', required: 'Tick the box so we can email you about early access.' },
  };
  if (mode === 'mock') {
    var note = document.createElement('p');
    note.className = 'tw-devnote';
    note.textContent = 'Development preview: registrations are kept in this browser only and not sent anywhere.' +
      (campaign.utm_source ? ' Campaign: ' + [campaign.utm_source, campaign.utm_medium, campaign.utm_campaign].filter(Boolean).join(' / ') + '.' : '');
    form.insertBefore(note, form.firstChild);
  }

  function tidy(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
  function read() {
    return {
      email: tidy(form.elements.email.value).toLowerCase(),
      town: tidy(form.elements.town.value),
      favourite_cafe: tidy(form.elements.favourite_cafe.value),
      consent: form.elements.consent.checked,
    };
  }
  function check(d) {
    var errs = {};
    if (!d.email) errs.email = FIELDS.email.required;
    else if (d.email.length > 254 || !EMAIL_RE.test(d.email)) errs.email = FIELDS.email.bad;
    ['town', 'favourite_cafe'].forEach(function (k) {
      if (d[k].length > FIELDS[k].max) errs[k] = FIELDS[k].label + ' must be ' + FIELDS[k].max + ' characters or fewer.';
    });
    if (!d.consent) errs.consent = FIELDS.consent.required;
    return errs;
  }
  function setErr(k, msg) {
    var input = document.getElementById(FIELDS[k].id), p = document.getElementById(FIELDS[k].id + '-err');
    if (msg) { input.setAttribute('aria-invalid', 'true'); p.textContent = msg; p.hidden = false; }
    else { input.removeAttribute('aria-invalid'); p.textContent = ''; p.hidden = true; }
  }
  function showErrors(errs) {
    var keys = Object.keys(FIELDS).filter(function (k) { return errs[k]; });
    Object.keys(FIELDS).forEach(function (k) { setErr(k, errs[k]); });
    if (!keys.length) { summary.hidden = true; summary.innerHTML = ''; return; }
    summary.innerHTML = '<p><strong>Please check ' + (keys.length === 1 ? 'this' : 'these') + ':</strong></p><ul>' +
      keys.map(function (k) { return '<li><a href="#' + FIELDS[k].id + '">' + errs[k] + '</a></li>'; }).join('') + '</ul>';
    summary.hidden = false;
    summary.focus();
  }
  function problem(html) { summary.innerHTML = '<p>' + html + '</p>'; summary.hidden = false; summary.focus(); }
  summary.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]'); if (!a) return;
    e.preventDefault();
    var el = document.getElementById(a.getAttribute('href').slice(1)); if (el) el.focus();
  });
  form.addEventListener('input', function (e) {
    var k = e.target.name; if (!FIELDS[k] || e.target.getAttribute('aria-invalid') !== 'true') return;
    if (!check(read())[k]) setErr(k, '');
  });
  form.addEventListener('change', function (e) {
    if (e.target.name === 'consent' && e.target.checked) setErr('consent', '');
  });

  /* ---- sending ---- */
  function send(d) {
    var body = {
      p_email: d.email, p_town: d.town || null, p_favourite_cafe: d.favourite_cafe || null,
      p_consent: d.consent === true, p_consent_version: cfg.consentVersion,
      p_source: 'treats_page',
      p_utm_source: campaign.utm_source || null, p_utm_medium: campaign.utm_medium || null, p_utm_campaign: campaign.utm_campaign || null,
      p_website: form.elements.website.value || null,
      p_elapsed_ms: Math.min(Date.now() - shownAt, 2147483647),
    };
    return mode === 'mock' ? mockSend(body) : supabaseSend(body);
  }
  function supabaseSend(body) {
    var ctrl = 'AbortController' in window ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
    return fetch(conn.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/treats_early_access_join', {
      method: 'POST',
      headers: { apikey: conn.anonKey, Authorization: 'Bearer ' + conn.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) return { ok: false, code: 'server' };
      return res.json().catch(function () { return { ok: false, code: 'server' }; });
    }, function () {
      if (timer) clearTimeout(timer);
      return { ok: false, code: 'network' };
    });
  }
  function mockSend(body) {
    var sim = new URLSearchParams(location.search).get('simulate');
    return new Promise(function (r) { setTimeout(r, 700); }).then(function () {
      if (sim === 'network' || sim === 'server' || sim === 'rate_limited') return { ok: false, code: sim };
      if (sim === 'invalid') return { ok: false, code: 'invalid', fields: ['email'] };
      if (body.p_website) return { ok: true };
      var key = 'cupd-treats-early-access-dev', all = [];
      try { all = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) {}
      var same = all.filter(function (x) { return x.p_email === body.p_email; })[0];
      if (same) same.count = (same.count || 1) + 1; else all.push(Object.assign({ at: new Date().toISOString(), count: 1 }, body));
      try { localStorage.setItem(key, JSON.stringify(all)); } catch (e) {}
      return { ok: true };
    });
  }

  var MESSAGES = {
    network: 'We couldn’t reach our server, so nothing was saved. Check your connection and try again.',
    server: 'Something went wrong on our side, so nothing was saved. Please try again in a moment.',
    rate_limited: 'We’ve had a lot of registrations in a short time, so nothing was saved just now. Please try again in a little while.',
  };

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submit.disabled) return;
    var d = read(), errs = check(d);
    showErrors(errs);
    if (Object.keys(errs).length) return;
    submit.disabled = true; submit.setAttribute('aria-busy', 'true'); submit.textContent = 'Sending…';
    send(d).then(function (r) {
      submit.disabled = false; submit.removeAttribute('aria-busy'); submit.textContent = LABEL;
      if (r && r.ok) { form.hidden = true; done.hidden = false; done.focus(); return; }
      if (r && r.code === 'invalid' && r.fields && r.fields.length) {
        var map = {};
        r.fields.forEach(function (k) {
          if (k === 'email') map.email = FIELDS.email.bad;
          else if (k === 'consent' && !d.consent) map.consent = FIELDS.consent.required;
          else if (FIELDS[k]) map[k] = FIELDS[k].label + ' isn’t valid.';
        });
        if (Object.keys(map).length) return showErrors(map);
      }
      problem(MESSAGES[r && r.code] || MESSAGES.server);
    });
  });
})();
