/* Cupd. Business — enquiry form.
   ---------------------------------------------------------------------------
   Renders a form from enquiry-schema.js into [data-enquiry-form]:

     <div data-enquiry-form
          data-types="partnership,licensing"   which types to offer (default: all)
          data-default="partnership">          preselected type (or ?type= in the URL)
     </div>

   Every field is rendered once; choosing a type (or answering a question
   with follow-ups) shows, hides and relabels fields in place, so answers
   survive switching type. Hidden fields are never validated or sent.
   ------------------------------------------------------------------------- */
(function () {
  'use strict';

  var root = document.querySelector('[data-enquiry-form]');
  var S = window.CupdEnquirySchema;
  var svc = window.CupdEnquiries;
  var cfg = window.CUPD_BUSINESS || {};
  var Biz = window.CupdBiz || {};
  if (!root || !S || !svc) return;

  var SECTIONS = [['you', 'about you'], ['business', 'about your business'], ['enquiry', 'your enquiry']];

  var allowed = (root.getAttribute('data-types') || S.typeValues.join(','))
    .split(',').map(function (s) { return s.trim(); })
    .filter(function (t) { return S.typeValues.indexOf(t) !== -1; });
  var urlType = new URLSearchParams(location.search).get('type');
  var initialType = allowed.indexOf(urlType) !== -1 ? urlType
    : allowed.indexOf(root.getAttribute('data-default')) !== -1 ? root.getAttribute('data-default')
    : allowed.length === 1 ? allowed[0] : '';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function domId(f) { return f.id || f.name; }
  function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function val(v, type) { return S.forType(v, type); }

  /* ---------- build ---------- */

  function fieldHtml(f) {
    var id = domId(f);
    var err = '<p class="err" id="' + id + '-err"></p>';
    var hint = '<p class="hint" id="' + id + '-hint" hidden></p>';
    var labelText = '<span data-label></span> <span class="opt" data-opt hidden>(optional)</span>';
    var describedby = id + '-hint ' + id + '-err';

    if (f.kind === 'radio' || f.kind === 'checks') {
      var type = f.kind === 'radio' ? 'radio' : 'checkbox';
      return '<fieldset class="choices field" data-field="' + id + '" aria-describedby="' + describedby + '" hidden>' +
        '<legend>' + labelText + '</legend>' + hint + err +
        '<div class="choice-grid c' + (f.cols || 3) + '">' +
        f.options.map(function (o) {
          return '<label class="choice"><input type="' + type + '" name="' + id + '" value="' + esc(o[0]) + '"><span>' + esc(o[1]) + '</span></label>';
        }).join('') + '</div></fieldset>';
    }
    var input;
    if (f.kind === 'textarea') {
      input = '<textarea class="textarea" id="' + id + '" name="' + id + '" maxlength="' + f.max + '" aria-describedby="' + describedby + ' ' + id + '-count"></textarea>' +
        '<p class="hint" id="' + id + '-count" aria-live="polite">' + f.max + ' characters left.</p>';
    } else {
      var t = f.kind === 'email' ? 'email' : f.kind === 'tel' ? 'tel' : 'text';
      input = '<input class="input" id="' + id + '" name="' + id + '" type="' + t + '"' +
        (f.autocomplete ? ' autocomplete="' + f.autocomplete + '"' : '') +
        (f.kind === 'email' ? ' inputmode="email" spellcheck="false" autocapitalize="none"' : '') +
        (f.kind === 'tel' ? ' inputmode="tel"' : '') +
        (f.max ? ' maxlength="' + f.max + '"' : '') +
        (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') +
        ' aria-describedby="' + describedby + '">';
    }
    return '<div class="field" data-field="' + id + '" hidden>' +
      '<label for="' + id + '">' + labelText + '</label>' + hint + err + input + '</div>';
  }

  var typeSection = allowed.length > 1
    ? '<fieldset class="form-section" data-section="type">' +
        '<legend><span data-num></span>what’s this about?</legend>' +
        '<fieldset class="choices field" data-field="type" aria-describedby="type-err">' +
          '<legend class="sr-only">Enquiry type</legend>' +
          '<p class="err" id="type-err"></p>' +
          '<div class="type-grid">' +
          S.types.filter(function (t) { return allowed.indexOf(t[0]) !== -1; }).map(function (t) {
            return '<label class="type-choice"><input type="radio" name="type" value="' + t[0] + '">' +
              '<span><strong>' + esc(t[1]) + '</strong><small>' + esc(t[2]) + '</small></span></label>';
          }).join('') +
          '</div></fieldset>' +
        '<p class="hint" id="type-prompt">Choose one to see the questions that apply.</p>' +
      '</fieldset>'
    : '<input type="hidden" name="type" value="' + esc(allowed[0]) + '">';

  var sectionsHtml = SECTIONS.map(function (s) {
    return '<fieldset class="form-section" data-section="' + s[0] + '" hidden>' +
      '<legend><span data-num></span>' + s[1] + '</legend>' +
      S.fields.filter(function (f) { return f.section === s[0]; }).map(fieldHtml).join('') +
      '</fieldset>';
  }).join('');

  root.innerHTML =
    '<div class="notice notice-warn" id="mode-notice" hidden></div>' +
    '<form class="form" id="enquiry-form" novalidate hidden>' +
      '<div class="error-summary" id="error-summary" tabindex="-1" hidden aria-labelledby="error-summary-title">' +
        '<h2 id="error-summary-title">Please check the following.</h2><ul id="error-list"></ul></div>' +
      '<div class="notice notice-error" id="submit-error" role="alert" hidden></div>' +
      typeSection +
      '<p class="sr-only" id="type-live" aria-live="polite"></p>' +
      sectionsHtml +
      '<div class="hp" aria-hidden="true"><label for="website-hp">Leave this empty</label>' +
        '<input id="website-hp" name="website-hp" type="text" tabindex="-1" autocomplete="off"></div>' +
      '<div class="field" data-field="consent" data-after-type hidden><p class="err" id="consent-err"></p>' +
        '<label class="check"><input type="checkbox" id="consent" name="consent" aria-describedby="consent-err">' +
        '<span id="consent-text"></span></label></div>' +
      '<div class="submit-row" data-after-type hidden>' +
        '<button class="btn" type="submit" id="submit"><span class="btn-label">send enquiry →</span></button>' +
        '<p class="small-print">We’ll only use these details to reply to your enquiry and talk to you about Cupd. Business. ' +
        'See our <a href="/privacy.html">privacy policy</a>.</p></div>' +
    '</form>' +
    '<div class="confirm" id="confirm" tabindex="-1" hidden></div>';

  var form = root.querySelector('#enquiry-form');
  var notice = root.querySelector('#mode-notice');
  var summary = root.querySelector('#error-summary');
  var list = root.querySelector('#error-list');
  var submitError = root.querySelector('#submit-error');
  var confirmEl = root.querySelector('#confirm');
  var btn = root.querySelector('#submit');
  var live = root.querySelector('#type-live');

  /* ---------- mode ---------- */

  var mode = svc.status();
  if (mode === 'mock') {
    notice.innerHTML = '<strong>Development preview.</strong>Enquiries are saved in this browser only. ' +
      'Nothing is sent to Cupd., and no one will see or reply to what you enter here.';
    notice.hidden = false;
    form.hidden = false;
  } else if (mode === 'supabase') {
    form.hidden = false;
  } else {
    var email = esc(cfg.contactEmail || 'support@cupd.co.uk');
    notice.className = 'notice';
    notice.innerHTML = '<strong>Enquiries aren’t open yet.</strong>We’re getting Cupd. Business ready. ' +
      'In the meantime, email <a href="mailto:' + email + '?subject=Cupd.%20for%20Business">' + email + '</a>.';
    notice.hidden = false;
  }

  /* ---------- read ---------- */

  function read() {
    var typeInput = form.querySelector('input[name="type"]:checked') || form.querySelector('input[type="hidden"][name="type"]');
    var d = { type: typeInput ? typeInput.value : '' };
    S.fields.forEach(function (f) {
      if (!d.type || !(f.types === '*' || f.types.indexOf(d.type) !== -1)) return;
      var id = domId(f);
      if (f.kind === 'radio') {
        var r = form.querySelector('input[name="' + id + '"]:checked');
        d[f.name] = r ? r.value : '';
      } else if (f.kind === 'checks') {
        d[f.name] = Array.prototype.map.call(form.querySelectorAll('input[name="' + id + '"]:checked'), function (c) { return c.value; });
      } else {
        var el = form.querySelector('#' + id);
        var v = el ? el.value : '';
        v = f.kind === 'textarea' ? String(v).trim() : clean(v);
        if (f.kind === 'email') v = v.toLowerCase();
        d[f.name] = v;
      }
    });
    d.consent = form.querySelector('#consent').checked;
    d.honeypot = clean(form.querySelector('#website-hp').value);
    return d;
  }

  /* ---------- show, hide, relabel ---------- */

  var lastType = null;
  function update() {
    var d = read();
    var type = d.type;
    S.fields.forEach(function (f) {
      var w = form.querySelector('[data-field="' + domId(f) + '"]');
      var show = S.visible(f, d);
      w.hidden = !show;
      if (!show) { clearError(domId(f)); return; }
      w.querySelector('[data-label]').textContent = val(f.label, type);
      var optional = typeof f.optional === 'function' ? f.optional(d) : !!f.optional;
      w.querySelector('[data-opt]').hidden = !optional;
      var hint = w.querySelector('#' + domId(f) + '-hint');
      var h = val(f.hint, type);
      hint.textContent = h || '';
      hint.hidden = !h;
    });
    var n = 0;
    form.querySelectorAll('.form-section').forEach(function (sec) {
      var isType = sec.getAttribute('data-section') === 'type';
      var any = isType || !!sec.querySelector('[data-field]:not([hidden])');
      sec.hidden = !any || (!isType && !type);
      if (!sec.hidden) sec.querySelector('[data-num]').textContent = String(++n).padStart(2, '0') + ' / ';
    });
    form.querySelectorAll('[data-after-type]').forEach(function (el) { el.hidden = !type; });
    var prompt = form.querySelector('#type-prompt');
    if (prompt) prompt.hidden = !!type;
    form.querySelector('#consent-text').textContent = svc.consentText(type) || '';
    if (type !== lastType) {
      if (lastType !== null && type) {
        var t = S.types.filter(function (x) { return x[0] === type; })[0];
        live.textContent = 'Showing questions for ' + t[1] + '.';
      }
      lastType = type;
      clearError('type');
    }
  }

  /* ---------- errors ---------- */

  function wrap(id) { return form.querySelector('[data-field="' + id + '"]'); }
  function focusTarget(id) {
    var w = wrap(id);
    if (!w) return null;
    return w.querySelector('input:not([type=radio]):not([type=checkbox]), textarea') ||
      w.querySelector('input[type=checkbox]#consent') || w.querySelector('input');
  }
  function setError(id, message) {
    var w = wrap(id);
    if (!w) return;
    w.classList.toggle('has-error', !!message);
    var e = form.querySelector('#' + id + '-err');
    if (e) e.textContent = message || '';
    var target = w.tagName === 'FIELDSET' ? w : w.querySelector('input, textarea');
    if (target) { if (message) target.setAttribute('aria-invalid', 'true'); else target.removeAttribute('aria-invalid'); }
  }
  function clearError(id) { setError(id, ''); }

  function showErrors(errors) {
    form.querySelectorAll('.has-error').forEach(function (w) { clearError(w.getAttribute('data-field')); });
    errors.forEach(function (e) { setError(e.id || e.field, e.message); });
    list.innerHTML = '';
    errors.forEach(function (e) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      var t = focusTarget(e.id || e.field);
      a.href = '#' + ((t && t.id) || e.id || e.field);
      a.textContent = e.message;
      a.addEventListener('click', function (ev) {
        ev.preventDefault();
        var x = focusTarget(e.id || e.field);
        if (x) { x.focus(); x.scrollIntoView({ block: 'center', behavior: Biz.reduceMotion ? 'auto' : 'smooth' }); }
      });
      li.appendChild(a);
      list.appendChild(li);
    });
    summary.hidden = errors.length === 0;
  }

  function errorFor(id, d) {
    return S.validate(d).filter(function (e) { return (e.id || e.field) === id; })[0];
  }

  form.addEventListener('change', onEdit);
  form.addEventListener('input', onEdit);
  function onEdit(ev) {
    var t = ev.target;
    if (t.name === 'type' || ev.type === 'change') update();
    if (t.tagName === 'TEXTAREA') {
      var left = t.maxLength - t.value.length;
      var c = form.querySelector('#' + t.id + '-count');
      if (c) c.textContent = left + (left === 1 ? ' character left.' : ' characters left.');
    }
    var id = t.name === 'consent' ? 'consent' : t.name;
    var w = wrap(id);
    if (!w || !w.classList.contains('has-error')) return;
    var e = errorFor(id, read());
    setError(id, e ? e.message : '');
  }
  form.addEventListener('focusout', function (ev) {
    var t = ev.target;
    if (!t.value || (t.type !== 'email' && t.type !== 'tel')) return;
    var e = errorFor(t.name, read());
    setError(t.name, e ? e.message : '');
  });

  /* ---------- submit ---------- */

  var pendingId = svc.newId(); // reused on retry so nothing is stored twice
  var busy = false;

  function setBusy(on) {
    busy = on;
    btn.disabled = on;
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
    btn.innerHTML = on
      ? '<span class="spinner" aria-hidden="true"></span><span class="btn-label">sending…</span>'
      : '<span class="btn-label">send enquiry →</span>';
    form.querySelectorAll('input, textarea').forEach(function (i) { i.readOnly = on; });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (busy) return;
    submitError.hidden = true;
    var d = read();
    var errors = S.validate(d);
    showErrors(errors);
    if (errors.length) {
      summary.focus();
      summary.scrollIntoView({ block: 'start', behavior: Biz.reduceMotion ? 'auto' : 'smooth' });
      return;
    }
    // Honeypot filled: almost certainly a bot. Store nothing, reveal nothing.
    if (d.honeypot) { renderConfirm(d, { id: pendingId, backend: 'discarded' }); return; }

    setBusy(true);
    svc.submit(d, pendingId).then(function (result) {
      setBusy(false);
      pendingId = svc.newId();
      renderConfirm(d, result);
    }, function (err) {
      setBusy(false);
      var msg;
      if (err && err.kind === 'network') msg = '<strong>We couldn’t send your enquiry.</strong>Check your connection and try again. Your answers are still here.';
      else if (err && err.kind === 'closed') msg = '<strong>Enquiries aren’t open yet.</strong>Nothing was sent.';
      else msg = '<strong>Something went wrong on our side.</strong>Your enquiry wasn’t saved. Please try again in a minute, or email ' + esc(cfg.contactEmail || 'support@cupd.co.uk') + '.';
      submitError.innerHTML = msg;
      submitError.hidden = false;
      submitError.scrollIntoView({ block: 'center' });
    });
  });

  function answerText(f, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '—';
    if (f.options) {
      var map = {};
      f.options.forEach(function (o) { map[o[0]] = o[1]; });
      return (Array.isArray(v) ? v : [v]).map(function (x) { return map[x] || x; }).join(', ');
    }
    return v;
  }

  function renderConfirm(d, result) {
    var dev = result.backend === 'mock';
    var t = S.types.filter(function (x) { return x[0] === d.type; })[0];
    var rows = [['Enquiry', t[1]]];
    S.fields.forEach(function (f) { if (S.visible(f, d)) rows.push([val(f.label, d.type), answerText(f, d[f.name])]); });
    rows.push(['Contact consent', 'Yes']);
    var dl = rows.map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('');
    var ref = esc(String(result.id).slice(0, 8).toUpperCase());
    var what = d.type === 'loyalty' ? 'application' : 'enquiry';

    confirmEl.innerHTML = dev
      ? '<div class="notice notice-warn"><strong>Development preview: this ' + what + ' has not been sent to Cupd.</strong>' +
        'It was saved in this browser only (localStorage), so the form and confirmation can be tested. No one will see it or reply.</div>' +
        '<div><div class="eyebrow">saved locally / ref ' + ref + '</div><h2>saved for testing.</h2></div>' +
        '<p class="lead">This is what the sender would see once enquiries are connected, with the details they sent.</p>' +
        '<dl class="summary-list">' + dl + '</dl>' +
        '<div class="btn-row"><a class="btn btn-auto" href="/business/">back to Cupd. Business</a>' +
        '<button class="btn btn-ghost btn-auto" type="button" id="again">test another enquiry</button></div>'
      : '<div><div class="eyebrow">' + what + ' received / ref ' + ref + '</div><h2>thank you.</h2></div>' +
        '<p class="lead">We’ve received your ' + what + ' from ' + esc(d.organisation) + '. We’ll reply to ' + esc(d.email) + '.</p>' +
        '<p class="body-copy">' + (d.type === 'advertising' ? 'This is an expression of interest, not a booking. Nothing will be charged.' : 'Getting in touch doesn’t commit you to anything, and nothing will be charged.') + '</p>' +
        '<dl class="summary-list">' + dl + '</dl>' +
        '<div class="btn-row"><a class="btn btn-auto" href="/business/">back to Cupd. Business</a></div>';

    form.hidden = true;
    notice.hidden = true;
    confirmEl.hidden = false;
    confirmEl.focus();
    confirmEl.scrollIntoView({ block: 'start' });

    var again = confirmEl.querySelector('#again');
    if (again) again.addEventListener('click', function () {
      form.reset();
      showErrors([]);
      confirmEl.hidden = true;
      form.hidden = false;
      notice.hidden = false;
      if (initialType) { var r = form.querySelector('input[name="type"][value="' + initialType + '"]'); if (r) r.checked = true; }
      update();
      (form.querySelector('input[name="type"]:not([type=hidden])') || form.querySelector('input')).focus();
    });
  }

  /* ---------- start ---------- */

  if (initialType) {
    var pre = form.querySelector('input[name="type"][value="' + initialType + '"]');
    if (pre) pre.checked = true;
  }
  // ?interest=offers ticks that product on a general enquiry.
  var interest = new URLSearchParams(location.search).get('interest');
  if (interest) {
    var box = form.querySelector('input[name="products"][value="' + interest.replace(/[^a-z-]/g, '') + '"]');
    if (box) box.checked = true;
  }
  update();

  /* ---------- local review controls ---------- */

  Biz.devbarExtras && Biz.devbarExtras.push(function (body) {
    if (mode !== 'mock') return;
    var w = document.createElement('div');
    w.className = 'devbar-links';
    w.innerHTML =
      '<label>submit result <select id="dev-sim"><option value="">succeeds</option>' +
      '<option value="error">network error</option><option value="server">server error</option></select></label>' +
      '<button type="button" id="dev-fill">fill example</button>' +
      '<button type="button" id="dev-dump">log saved (' + svc.listLocal().length + ')</button>' +
      '<button type="button" id="dev-clear">clear saved</button>';
    body.appendChild(w);
    var sel = w.querySelector('#dev-sim');
    sel.value = svc.simulation();
    sel.addEventListener('change', function () { svc.setSimulation(sel.value); });
    w.querySelector('#dev-fill').addEventListener('click', function () { fillExample(); });
    w.querySelector('#dev-dump').addEventListener('click', function () { console.table(svc.listLocal()); }); // eslint-disable-line no-console
    w.querySelector('#dev-clear').addEventListener('click', function () {
      svc.clearLocal();
      w.querySelector('#dev-dump').textContent = 'log saved (0)';
    });
  });

  function fillExample() {
    var d = read();
    if (!d.type) {
      var first = form.querySelector('input[name="type"]');
      first.checked = true;
      update();
      d = read();
    }
    function set(id, v) { var el = form.querySelector('#' + id); if (el) el.value = v; }
    function pick(name, v) { var el = form.querySelector('input[name="' + name + '"][value="' + v + '"]'); if (el) el.checked = true; }
    set('contactName', 'Alex Example');
    set('email', 'alex@example.com');
    set('organisation', 'Example Coffee Co.');
    ({
      loyalty: function () { set('cafeLocation', 'High Street, Belfast BT1'); pick('locationCount', '1'); pick('currentLoyalty', 'paper'); pick('dailyCustomers', '150-300'); },
      advertising: function () { pick('advertiserType', 'roaster'); pick('adFormats', 'feed'); pick('budget', '100-500'); },
      partnership: function () { pick('partnerType', 'roaster'); set('message', 'A launch campaign for a new single origin.'); },
      licensing: function () { pick('techType', 'pos'); pick('techInterests', 'integration'); set('message', 'Issuing stamps from our till.'); },
      general: function () { pick('products', 'insights'); set('message', 'When will Insights be available?'); },
    })[d.type]();
    form.querySelector('#consent').checked = true;
    update();
  }
})();
