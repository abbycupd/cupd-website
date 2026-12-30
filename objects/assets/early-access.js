/* Cupd. Objects: early-access list for Collection 001.
   ---------------------------------------------------------------------------
   Sends the form to one database function, objects_early_access_join(), with
   the public anon key from early-access-config.js. The function validates,
   records consent, rate-limits and de-duplicates on the server; the checks
   here mirror it so people see mistakes straight away. Email only: nothing
   else is asked for. Adapted from the Treats early-access form.

   Where it can run:
     supabase   on cupd.co.uk when early-access-config.js is enabled
     local      on development hosts when the local preview server supplies
                a config with local: true (a local Supabase stack)
     mock       on other development hosts: kept in this browser, never sent.
                ?simulate=network|server|rate_limited|invalid tries the errors.
     (nothing)  anywhere else: the form stays hidden and "opens soon" shows.

   Campaign attribution: utm_source, utm_medium and utm_campaign are read once
   from the address, kept in memory only (no cookies or storage), sent with
   the registration, and removed from the address bar. */
(function () {
  'use strict';

  var cfg = window.CUPD_OBJECTS_EARLY_ACCESS || {};
  var form = document.getElementById('ob-form');
  if (!form) return;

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
  var ready = cfg.enabled && cfg.consentVersion && cfg.supabaseUrl && cfg.anonKey;
  var mode = isDev ? (ready && cfg.local === true ? 'supabase' : 'mock') : (ready ? 'supabase' : null);
  var soon = document.getElementById('ob-soon');
  if (!mode) return;
  form.hidden = false;
  if (soon) soon.hidden = true;

  var done = document.getElementById('ob-done');
  var summary = document.getElementById('ob-summary');
  var submit = document.getElementById('ob-submit');
  var LABEL = submit.textContent;
  var shownAt = Date.now();
  var version = cfg.consentVersion || '2026-12-30';

  var EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,}$/i;
  var FIELDS = {
    email: { id: 'ob-email', required: 'Enter your email address.', bad: 'Enter an email address like name@example.com.' },
    consent: { id: 'ob-consent', required: 'Tick the box so we can email you about early access.' },
  };
  if (mode === 'mock') {
    var note = document.createElement('p');
    note.className = 'ob-devnote';
    note.textContent = 'Development preview: registrations are kept in this browser only and not sent anywhere.';
    form.insertBefore(note, form.firstChild);
  }

  function read() {
    return {
      email: String(form.elements.email.value || '').replace(/\s+/g, ' ').trim().toLowerCase(),
      consent: form.elements.consent.checked,
    };
  }
  function check(d) {
    var errs = {};
    if (!d.email) errs.email = FIELDS.email.required;
    else if (d.email.length > 254 || !EMAIL_RE.test(d.email)) errs.email = FIELDS.email.bad;
    if (!d.consent) errs.consent = FIELDS.consent.required;
    return errs;
  }
  function setErr(k, msg) {
    var input = document.getElementById(FIELDS[k].id), p = document.getElementById(FIELDS[k].id + '-err');
    if (msg) { input.setAttribute('aria-invalid', 'true'); p.textContent = msg; p.hidden = false; }
    else { input.removeAttribute('aria-invalid'); p.textContent = ''; p.hidden = true; }
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function showErrors(errs) {
    var keys = Object.keys(FIELDS).filter(function (k) { return errs[k]; });
    Object.keys(FIELDS).forEach(function (k) { setErr(k, errs[k]); });
    clear(summary);
    if (!keys.length) { summary.hidden = true; return; }
    var p = document.createElement('p'), b = document.createElement('strong'), ul = document.createElement('ul');
    b.textContent = 'Please check ' + (keys.length === 1 ? 'this' : 'these') + ':';
    p.appendChild(b);
    keys.forEach(function (k) {
      var li = document.createElement('li'), a = document.createElement('a');
      a.href = '#' + FIELDS[k].id; a.textContent = errs[k];
      li.appendChild(a); ul.appendChild(li);
    });
    summary.appendChild(p); summary.appendChild(ul);
    summary.hidden = false;
    summary.focus();
  }
  function problem(text) {
    clear(summary);
    var p = document.createElement('p'); p.textContent = text; summary.appendChild(p);
    summary.hidden = false; summary.focus();
  }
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

  function send(d) {
    var body = {
      p_email: d.email,
      p_consent: d.consent === true, p_consent_version: version,
      p_source: 'objects_page',
      p_utm_source: campaign.utm_source || null, p_utm_medium: campaign.utm_medium || null, p_utm_campaign: campaign.utm_campaign || null,
      p_website: form.elements.website.value || null,
      p_elapsed_ms: Math.min(Date.now() - shownAt, 2147483647),
    };
    return mode === 'mock' ? mockSend(body) : supabaseSend(body);
  }
  function supabaseSend(body) {
    var ctrl = 'AbortController' in window ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
    return fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/objects_early_access_join', {
      method: 'POST',
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' },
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
    return new Promise(function (r) { setTimeout(r, 600); }).then(function () {
      if (sim === 'network' || sim === 'server' || sim === 'rate_limited') return { ok: false, code: sim };
      if (sim === 'invalid') return { ok: false, code: 'invalid', fields: ['email'] };
      if (body.p_website) return { ok: true };
      var key = 'cupd-objects-early-access-dev', all = [];
      try { all = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) {}
      if (!all.some(function (x) { return x.p_email === body.p_email; })) all.push(Object.assign({ at: new Date().toISOString() }, body));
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
          else if (k === 'consent') map.consent = FIELDS.consent.required;
        });
        if (Object.keys(map).length) return showErrors(map);
      }
      problem(MESSAGES[r && r.code] || MESSAGES.server);
    });
  });
})();
