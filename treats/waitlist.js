/* Cupd. Treats: café waiting list ("For the independents.")
   ---------------------------------------------------------------------------
   Sends the form to one database function, treats_cafe_waitlist_join(), with
   the public anon key (see waitlist-config.js). The function validates,
   rate-limits and de-duplicates on the server; the checks here mirror it so
   people see mistakes straight away.

   Where it can run:
     supabase   when waitlist-config.js is enabled and complete
     mock       on development hosts only (localhost, private network): saves
                in this browser, never sent anywhere. ?simulate=network|server|
                rate_limited|invalid to try the error states.
     (nothing)  anywhere else: the section stays hidden.

   Same patterns as the Cupd. Business enquiry form (business/assets/enquiries.js):
   timeout, idempotent retries, an error summary, and no service-role key. */
(function () {
  'use strict';

  var cfg = window.CUPD_TREATS_WAITLIST || {};
  var section = document.getElementById('for-cafes');
  if (!section) return;

  var host = location.hostname;
  var isDev = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) || /\.local$/.test(host) ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  var mode = cfg.enabled && cfg.supabaseUrl && cfg.anonKey ? 'supabase' : isDev ? 'mock' : null;
  if (!mode) return;                       // can't save: never show the form
  section.hidden = false;

  var form = document.getElementById('tw-form');
  var done = document.getElementById('tw-done');
  var summary = document.getElementById('tw-summary');
  var submit = document.getElementById('tw-submit');
  var shownAt = Date.now();

  var EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[a-z0-9.-]{1,253}\.[a-z]{2,}$/i;
  var LOCATIONS = ['1', '2', '3', '4-5', '6-10', '11+'];
  var FIELDS = {
    contact_name: { id: 'tw-name', label: 'Contact name', max: 100, required: 'Enter your name.' },
    cafe_name: { id: 'tw-cafe', label: 'Café name', max: 120, required: 'Enter your café’s name.' },
    email: { id: 'tw-email', label: 'Email address', max: 254, required: 'Enter your email address.', bad: 'Enter an email address like name@yourcafe.co.uk.' },
    town: { id: 'tw-town', label: 'Town / city', max: 80, required: 'Enter your town or city.' },
    locations: { id: 'tw-locs', label: 'Number of locations', required: 'Choose how many locations you have.' },
    loyalty_provider: { id: 'tw-prov', label: 'Current loyalty provider', max: 120 },
  };
  if (mode === 'mock') {
    var note = document.createElement('p');
    note.className = 'tw-devnote';
    note.textContent = 'Development preview: submissions are kept in this browser only and not sent anywhere.';
    form.insertBefore(note, form.firstChild);
  }

  function tidy(v) { return String(v || '').replace(/\s+/g, ' ').trim(); }
  function read() {
    var d = {};
    Object.keys(FIELDS).forEach(function (k) { d[k] = tidy(form.elements[k].value); });
    d.email = d.email.toLowerCase();
    return d;
  }
  function check(d) {
    var errs = {};
    Object.keys(FIELDS).forEach(function (k) {
      var f = FIELDS[k], v = d[k];
      if (!v) { if (f.required) errs[k] = f.required; return; }
      if (f.max && v.length > f.max) errs[k] = f.label + ' must be ' + f.max + ' characters or fewer.';
    });
    if (d.email && !errs.email && !EMAIL_RE.test(d.email)) errs.email = FIELDS.email.bad;
    if (d.locations && LOCATIONS.indexOf(d.locations) === -1) errs.locations = FIELDS.locations.required;
    return errs;
  }
  function showErrors(errs) {
    var keys = Object.keys(FIELDS).filter(function (k) { return errs[k]; });
    Object.keys(FIELDS).forEach(function (k) {
      var f = FIELDS[k], input = document.getElementById(f.id), p = document.getElementById(f.id + '-err');
      if (errs[k]) { input.setAttribute('aria-invalid', 'true'); p.textContent = errs[k]; p.hidden = false; }
      else { input.removeAttribute('aria-invalid'); p.textContent = ''; p.hidden = true; }
    });
    if (!keys.length) { summary.hidden = true; summary.innerHTML = ''; return; }
    summary.innerHTML = '<p><strong>Please check ' + (keys.length === 1 ? 'this' : 'these') + ':</strong></p><ul>' +
      keys.map(function (k) { return '<li><a href="#' + FIELDS[k].id + '">' + errs[k] + '</a></li>'; }).join('') + '</ul>';
    summary.hidden = false;
    summary.focus();
  }
  function problem(text) {
    summary.innerHTML = '<p>' + text + '</p>';
    summary.hidden = false;
    summary.focus();
  }
  summary.addEventListener('click', function (e) {
    var a = e.target.closest('a[href^="#"]'); if (!a) return;
    e.preventDefault();
    var el = document.getElementById(a.getAttribute('href').slice(1)); if (el) el.focus();
  });
  // clear a field's error as soon as it's fixed
  form.addEventListener('input', function (e) {
    var k = e.target.name; if (!FIELDS[k] || e.target.getAttribute('aria-invalid') !== 'true') return;
    var errs = check(read());
    if (!errs[k]) { e.target.removeAttribute('aria-invalid'); var p = document.getElementById(FIELDS[k].id + '-err'); p.hidden = true; p.textContent = ''; }
  });

  /* ------------------------------------------------------------ sending */
  function send(d) {
    var body = {
      p_contact_name: d.contact_name, p_cafe_name: d.cafe_name, p_email: d.email, p_town: d.town,
      p_locations: d.locations, p_loyalty_provider: d.loyalty_provider || null,
      p_website: form.elements.website.value || null,
      p_elapsed_ms: Math.min(Date.now() - shownAt, 2147483647),
      p_notice_version: cfg.noticeVersion || null,
    };
    return mode === 'mock' ? mockSend(body) : supabaseSend(body);
  }
  function supabaseSend(body) {
    var ctrl = 'AbortController' in window ? new AbortController() : null;
    var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
    return fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/treats_cafe_waitlist_join', {
      method: 'POST',
      headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + cfg.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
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
      var key = 'cupd-treats-waitlist-dev', all = [];
      try { all = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) {}
      var same = all.filter(function (x) { return x.p_email === body.p_email && x.p_cafe_name.toLowerCase() === body.p_cafe_name.toLowerCase(); })[0];
      if (same) Object.assign(same, body, { count: (same.count || 1) + 1 }); else all.push(Object.assign({ at: new Date().toISOString(), count: 1 }, body));
      localStorage.setItem(key, JSON.stringify(all));
      return { ok: true };
    });
  }

  var MESSAGES = {
    network: 'We couldn’t reach our server, so nothing was saved. Check your connection and try again.',
    server: 'Something went wrong on our side, so nothing was saved. Please try again in a moment.',
    // Same code for the per-connection and the overall limit, so don't blame the connection.
    rate_limited: 'We’ve had a lot of registrations in a short time, so nothing was saved just now. Please try again later, or email <a href="mailto:support@cupd.co.uk?subject=Cupd.%20Treats%20waiting%20list">support@cupd.co.uk</a> and we’ll add you.',
  };

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submit.disabled) return;
    var d = read(), errs = check(d);
    showErrors(errs);
    if (Object.keys(errs).length) return;
    submit.disabled = true; submit.setAttribute('aria-busy', 'true'); submit.textContent = 'Sending…';
    send(d).then(function (r) {
      submit.disabled = false; submit.removeAttribute('aria-busy'); submit.textContent = 'Register your interest';
      if (r && r.ok) {
        form.hidden = true; done.hidden = false; done.focus();
        return;
      }
      if (r && r.code === 'invalid' && r.fields && r.fields.length) {
        var map = {};
        r.fields.forEach(function (k) { if (FIELDS[k]) map[k] = k === 'email' ? FIELDS.email.bad : FIELDS[k].required || (FIELDS[k].label + ' isn’t valid.'); });
        if (Object.keys(map).length) return showErrors(map);
      }
      problem(MESSAGES[r && r.code] || MESSAGES.server);
    });
  });
})();
