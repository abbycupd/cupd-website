/* ==========================================================================
   Cupd. for cafés: the public demo (/cafes/demo/).
   Everything runs in this page's memory. The page's Content Security
   Policy blocks every network request (connect-src 'none'), so nothing can
   be saved or sent, by design. Uploaded photos become blob: URLs that only
   this tab can see.
   ========================================================================== */
(function () {
  'use strict';
  var P = window.CupdPreview, S = window.CupdSample;
  if (!P || !S) return;
  var esc = P.esc;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------ tabs */
  function tabs(list, onShow) {
    var btns = $$('[role="tab"]', list);
    function show(b, focus) {
      btns.forEach(function (x) {
        var on = x === b;
        x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1;
        onShow(x, on);
      });
      if (focus) b.focus();
    }
    btns.forEach(function (b, i) {
      b.addEventListener('click', function () { show(b); });
      b.addEventListener('keydown', function (e) {
        var k = e.key, j = k === 'ArrowRight' ? i + 1 : k === 'ArrowLeft' ? i - 1 : k === 'Home' ? 0 : k === 'End' ? btns.length - 1 : null;
        if (j == null) return;
        e.preventDefault(); show(btns[(j + btns.length) % btns.length], true);
      });
    });
    return show;
  }
  var mainTabs = $('.dm-tabs');
  var showMain = tabs(mainTabs, function (b, on) {
    $('#panel-' + b.getAttribute('data-tab')).hidden = !on;
    if (on && history.replaceState) history.replaceState(null, '', '#' + b.getAttribute('data-tab'));
  });
  var start = $('[data-tab="' + location.hash.slice(1) + '"]', mainTabs);
  if (start) showMain(start);

  /* ===================================================== 01 PROFILE */
  var published = S.profile();
  var draft = S.profile();
  var dirty = false;
  var phone = $('[data-phone]');
  var stateEl = $('[data-state]');
  var pubBtn = $('[data-publish]'), discardBtn = $('[data-discard]');

  function drawPhone() {
    phone.innerHTML = P.cafe(draft, { label: 'Live preview of Halfway Coffee in the Cupd. app' });
    P.paint(phone);
  }
  function changed() {
    dirty = JSON.stringify(draft) !== JSON.stringify(published);
    stateEl.textContent = dirty ? 'Saved as a draft · not published yet' : 'Published · no unpublished changes';
    stateEl.classList.toggle('is-draft', dirty);
    pubBtn.disabled = !dirty; discardBtn.disabled = !dirty;
    drawPhone();
  }
  pubBtn.addEventListener('click', function () {
    published = JSON.parse(JSON.stringify(draft));
    changed();
    stateEl.textContent = 'Published just now · customers see this version';
  });
  discardBtn.addEventListener('click', function () { draft = JSON.parse(JSON.stringify(published)); fill(); changed(); });

  tabs($('.dm-subtabs'), function (b, on) { $('[data-subpanel="' + b.getAttribute('data-sub') + '"]').hidden = !on; });

  /* story + simple text binds */
  function counts() {
    $$('[data-count]').forEach(function (c) {
      var k = c.getAttribute('data-count'), max = k === 'tagline' ? 80 : 1500;
      c.textContent = (max - (draft[k] || '').length) + ' characters left';
    });
  }
  $$('[data-bind]').forEach(function (el) {
    el.addEventListener('input', function () { draft[el.getAttribute('data-bind')] = el.value; counts(); changed(); });
  });

  /* photos */
  var uploads = [];
  function photoList() { return S.photos.concat(uploads); }
  function drawPhotos() {
    $('[data-cover]').innerHTML = photoList().map(function (ph, i) {
      return '<label class="dm-ph"><input type="radio" name="d-cover" value="' + esc(ph.url) + '"' + (draft.cover === ph.url ? ' checked' : '') + '><img src="' + esc(ph.url) + '" alt=""><span>' + esc(ph.label) + '</span></label>';
    }).join('');
    $('[data-gallery]').innerHTML = photoList().map(function (ph) {
      return '<label class="dm-ph"><input type="checkbox" value="' + esc(ph.url) + '"' + (draft.photos.indexOf(ph.url) !== -1 ? ' checked' : '') + '><img src="' + esc(ph.url) + '" alt=""><span>' + esc(ph.label) + '</span></label>';
    }).join('');
  }
  $('[data-cover]').addEventListener('change', function (e) { draft.cover = e.target.value; changed(); });
  $('[data-gallery]').addEventListener('change', function () {
    draft.photos = $$('[data-gallery] input:checked').map(function (x) { return x.value; });
    changed();
  });
  $('#d-upload').addEventListener('change', function (e) {
    var f = e.target.files && e.target.files[0];
    if (!f || !/^image\/(jpeg|png|webp)$/.test(f.type)) return;
    var url = URL.createObjectURL(f);
    uploads.push({ url: url, label: 'Your photo' });
    draft.cover = url;
    drawPhotos(); changed();
    e.target.value = '';
  });

  /* menu */
  function priceText(p) { return p == null ? '' : (p / 100).toFixed(2); }
  function drawMenu() {
    $('[data-menu]').innerHTML = draft.menu.map(function (sec, si) {
      return '<fieldset class="dm-sec"><legend class="visually-hidden">Menu section ' + (si + 1) + '</legend>' +
        '<div class="field"><label for="ms-' + si + '">Section</label><input type="text" id="ms-' + si + '" maxlength="40" value="' + esc(sec.section) + '" data-ms="' + si + '"></div>' +
        '<table class="dm-items"><thead><tr><th scope="col">Item</th><th scope="col">Price (£)</th><th scope="col">Marks</th><th scope="col"><span class="visually-hidden">Remove</span></th></tr></thead><tbody>' +
        sec.items.map(function (it, ii) {
          var id = si + '-' + ii;
          return '<tr><td><input type="text" maxlength="60" aria-label="Item name" value="' + esc(it.name) + '" data-mi="' + id + '" data-f="name"></td>' +
            '<td><input type="text" inputmode="decimal" aria-label="Price in pounds" value="' + esc(priceText(it.price_minor)) + '" data-mi="' + id + '" data-f="price"></td>' +
            '<td class="dm-tags">' + ['v', 'vg', 'gf'].map(function (t) {
              return '<label title="' + P.TAGS[t] + '"><input type="checkbox" data-mi="' + id + '" data-f="tag" value="' + t + '"' + ((it.tags || []).indexOf(t) !== -1 ? ' checked' : '') + '>' + t.toUpperCase() + '</label>';
            }).join('') + '</td>' +
            '<td><button type="button" class="dm-x" data-rm="' + id + '" aria-label="Remove ' + esc(it.name || 'item') + '">×</button></td></tr>';
        }).join('') + '</tbody></table>' +
        '<button type="button" class="text-link dm-add" data-add-item="' + si + '"><span>Add an item</span> <span aria-hidden="true">+</span></button></fieldset>';
    }).join('');
  }
  var menuEl = $('[data-menu]');
  menuEl.addEventListener('input', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-ms')) { draft.menu[+t.getAttribute('data-ms')].section = t.value; return changed(); }
    var mi = t.getAttribute('data-mi'); if (!mi) return;
    var ix = mi.split('-'), it = draft.menu[+ix[0]].items[+ix[1]], f = t.getAttribute('data-f');
    if (f === 'name') it.name = t.value;
    if (f === 'price') {
      var v = t.value.replace(/[£\s]/g, '');
      var ok = v === '' || /^\d{1,3}(\.\d{1,2})?$/.test(v);
      t.setAttribute('aria-invalid', String(!ok));
      if (ok) it.price_minor = v === '' ? null : Math.round(parseFloat(v) * 100);
    }
    changed();
  });
  menuEl.addEventListener('change', function (e) {
    var t = e.target; if (t.getAttribute('data-f') !== 'tag') return;
    var ix = t.getAttribute('data-mi').split('-'), it = draft.menu[+ix[0]].items[+ix[1]];
    it.tags = $$('[data-mi="' + ix.join('-') + '"][data-f="tag"]:checked', menuEl).map(function (x) { return x.value; });
    changed();
  });
  menuEl.addEventListener('click', function (e) {
    var rm = e.target.closest('[data-rm]'), add = e.target.closest('[data-add-item]');
    if (rm) { var ix = rm.getAttribute('data-rm').split('-'); draft.menu[+ix[0]].items.splice(+ix[1], 1); drawMenu(); changed(); }
    if (add) {
      var si = +add.getAttribute('data-add-item');
      draft.menu[si].items.push({ name: '', price_minor: null, note: '', tags: [] });
      drawMenu(); changed();
      var inputs = $$('[data-mi^="' + si + '-"][data-f="name"]', menuEl); inputs[inputs.length - 1].focus();
    }
  });
  $('[data-add-section]').addEventListener('click', function () {
    draft.menu.push({ section: 'New section', items: [{ name: '', price_minor: null, note: '', tags: [] }] });
    drawMenu(); changed();
    $('#ms-' + (draft.menu.length - 1)).select();
  });

  /* hours */
  function drawHours() {
    $('[data-hours]').innerHTML = '<caption class="visually-hidden">Opening hours</caption><tbody>' + P.DAYS.map(function (k) {
      var r = draft.hours[k][0], open = !!r;
      return '<tr><th scope="row">' + P.DAY_NAMES[k] + '</th>' +
        '<td><label class="dm-switch"><input type="checkbox" data-open="' + k + '"' + (open ? ' checked' : '') + '> ' + (open ? 'Open' : 'Closed') + '</label></td>' +
        '<td><label class="visually-hidden" for="h-' + k + '-a">' + P.DAY_NAMES[k] + ' opens</label><input type="time" id="h-' + k + '-a" data-time="' + k + '" data-i="0" value="' + (r ? r[0] : '08:00') + '"' + (open ? '' : ' disabled') + '></td>' +
        '<td><label class="visually-hidden" for="h-' + k + '-b">' + P.DAY_NAMES[k] + ' closes</label><input type="time" id="h-' + k + '-b" data-time="' + k + '" data-i="1" value="' + (r ? r[1] : '17:00') + '"' + (open ? '' : ' disabled') + '></td></tr>';
    }).join('') + '</tbody>';
  }
  var hoursEl = $('[data-hours]');
  hoursEl.addEventListener('change', function (e) {
    var t = e.target, k = t.getAttribute('data-open') || t.getAttribute('data-time');
    if (!k) return;
    if (t.hasAttribute('data-open')) {
      draft.hours[k] = t.checked ? [[$('#h-' + k + '-a').value, $('#h-' + k + '-b').value]] : [];
      drawHours();
    } else {
      var a = $('#h-' + k + '-a').value, b = $('#h-' + k + '-b').value;
      var bad = !(a && b && a < b);
      $('#h-' + k + '-b').setAttribute('aria-invalid', String(bad));
      if (!bad) draft.hours[k] = [[a, b]];
    }
    changed();
  });

  /* links + features */
  $$('[data-link]').forEach(function (el) {
    el.addEventListener('input', function () {
      var k = el.getAttribute('data-link'), v = el.value.trim();
      if (k === 'instagram' || k === 'tiktok') v = v.replace(/^@/, '');
      var ok = !v || (k === 'website' ? /^https:\/\/\S+\.\S+/.test(v) : k === 'phone' ? /^\+?[0-9 ()-]{6,20}$/.test(v) : /^[A-Za-z0-9._]{1,30}$/.test(v));
      el.setAttribute('aria-invalid', String(!ok));
      if (ok) { if (v) draft.links[k] = v; else delete draft.links[k]; changed(); }
    });
  });
  $('[data-features]').innerHTML = S.features.map(function (f, i) {
    return '<label class="check"><input type="checkbox" value="' + esc(f) + '" id="ft-' + i + '"><span>' + esc(f) + '</span></label>';
  }).join('');
  $('[data-features]').addEventListener('change', function () {
    draft.features = $$('[data-features] input:checked').map(function (x) { return x.value; });
    changed();
  });

  function fill() {
    $$('[data-bind]').forEach(function (el) { el.value = draft[el.getAttribute('data-bind')] || ''; });
    $$('[data-link]').forEach(function (el) { var k = el.getAttribute('data-link'); el.value = draft.links[k] ? (k === 'instagram' || k === 'tiktok' ? '@' : '') + draft.links[k] : ''; el.removeAttribute('aria-invalid'); });
    $$('[data-features] input').forEach(function (x) { x.checked = draft.features.indexOf(x.value) !== -1; });
    drawPhotos(); drawMenu(); drawHours(); counts();
  }
  fill(); changed();

  /* ====================================================== 02 TREATS */
  var T = {
    joined: false, stamps: 0, required: 8, reward: 'Any drink', colours: 0,
    code: null, codeExp: 0, scanned: false, stage: 'join', redeemed: 0, lastNew: false, staffMsg: '',
  };
  var SWATCHES = [
    { name: 'Forest', bg: '#1F2A24', fg: '#F5F1E8' },
    { name: 'Cream', bg: '#F5F1E8', fg: '#111111' },
    { name: 'Espresso', bg: '#3B2A20', fg: '#F2E6D2' },
    { name: 'Ink', bg: '#111111', fg: '#D9C7A8' },
  ];
  var custEl = $('[data-customer]'), staffEl = $('[data-staff]'), tipEl = $('[data-tip]');
  var timer = null;

  function newCode() {
    var d = ''; for (var i = 0; i < 8; i++) d += Math.floor(Math.random() * 10);
    T.code = d; T.codeExp = Date.now() + 60000;
  }
  function cardHtml() {
    var sw = SWATCHES[T.colours];
    return P.card({ cafe: 'Halfway Coffee', stamps: T.stamps, required: T.required, reward: T.reward, bg: sw.bg, fg: sw.fg, justStamped: T.lastNew && !still });
  }
  function setStage(s) {
    T.stage = s;
    var order = ['join', 'show', 'scan', 'stamp', 'full', 'redeem'];
    $$('[data-step]').forEach(function (li) {
      var i = order.indexOf(li.getAttribute('data-step')), cur = order.indexOf(s);
      li.classList.toggle('is-done', i < cur); li.classList.toggle('is-now', i === cur);
      if (i === cur) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }
  function ready() { return T.stamps >= T.required; }

  function drawCustomer() {
    var h = '<div class="dc-app"><div class="dc-bar"><span>‹ Halfway Coffee</span></div>';
    if (!T.joined) {
      h += '<div class="dc-body"><p class="dc-k">Cupd. Treats at this café</p><h4 class="dc-h">Collect a stamp with every visit.</h4>' +
        '<p class="dc-p">' + T.required + ' stamps → ' + esc(T.reward.toLowerCase()) + '. Free for customers.</p>' +
        '<button type="button" class="dc-btn" data-c="join">Join Halfway Coffee’s Treats</button></div>';
    } else {
      h += '<div class="dc-body">' + cardHtml();
      if (T.code && Date.now() < T.codeExp) {
        var left = Math.max(0, Math.ceil((T.codeExp - Date.now()) / 1000));
        h += '<div class="dc-code"><div class="dc-qr">' + (window.CupdQR ? window.CupdQR.svg('CUPD:DEMO:' + T.code, { margin: 1, alt: 'Jamie’s demo code' }) : '') + '</div>' +
          '<p class="dc-num">' + T.code.slice(0, 4) + ' ' + T.code.slice(4) + '</p><p class="dc-p">Show this at the counter · refreshes in ' + left + 's</p>' +
          '<button type="button" class="dc-link" data-c="hide">Hide code</button></div>';
      } else {
        h += '<button type="button" class="dc-btn" data-c="show">' + (ready() ? 'Show my code to redeem' : 'Show my code') + '</button>' +
          '<p class="dc-p">' + (ready() ? 'Your ' + esc(T.reward.toLowerCase()) + ' is ready.' : 'Show your code each visit to collect a stamp.') + '</p>';
      }
      if (T.redeemed) h += '<p class="dc-toast">Enjoy your ' + esc(T.reward.toLowerCase()) + '. Your card has started again.</p>';
      h += '</div>';
    }
    custEl.innerHTML = h + '</div>';
    P.paint(custEl);
  }

  function drawStaff() {
    var h = '<div class="ds-app"><div class="ds-bar"><b>Cupd. Business</b><span>Halfway Coffee · Market Street</span></div>';
    if (!T.scanned) {
      var showing = T.joined && T.code && Date.now() < T.codeExp;
      h += '<div class="ds-view' + (showing ? ' is-ready' : '') + '"><span class="ds-frame" aria-hidden="true"></span><p>' + (showing ? 'Jamie’s code is in view' : 'Point the camera at the customer’s code') + '</p></div>' +
        '<div class="ds-actions"><button type="button" class="ds-btn" data-s="scan"' + (showing ? '' : ' disabled') + '>Scan the code</button>' +
        '<span class="ds-hint">' + (showing ? 'In the real scanner this happens as soon as the code is in view.' : T.joined ? 'Ask Jamie to show their code on their phone.' : 'Jamie hasn’t joined yet.') + '</span></div>';
    } else {
      h += '<div class="ds-cust"><p class="ds-name">Jamie R.</p><p class="ds-bal"><b>' + Math.min(T.stamps, T.required) + '</b> of ' + T.required + ' stamps' + (ready() ? ' · <span class="ds-ready">reward ready</span>' : '') + '</p>' +
        (T.staffMsg ? '<p class="ds-msg" role="status">' + esc(T.staffMsg) + '</p>' : '') + '</div>' +
        '<div class="ds-actions">' +
        (ready() ? '<button type="button" class="ds-btn" data-s="redeem">Redeem: ' + esc(T.reward) + '</button>' : '<button type="button" class="ds-btn" data-s="stamp"' + (T.staffMsg ? ' disabled' : '') + '>Add 1 stamp</button>') +
        '<button type="button" class="ds-btn ds-ghost" data-s="next">Next customer</button></div>';
    }
    staffEl.innerHTML = h + '</div>';
  }

  var TIPS = {
    join: 'Start with Jamie’s phone: tap “Join”. Joining is free for customers.',
    show: 'Jamie opens their code. It changes every minute and works once, so a screenshot can’t be reused.',
    scan: 'Now you: scan Jamie’s code from the counter.',
    stamp: 'Add the stamp. The card on Jamie’s phone updates straight away.',
    full: 'One more visit, or skip ahead to fill the card.',
    redeem: 'The card is full. On Jamie’s next visit, scan their code and redeem the treat.',
  };
  function draw() {
    drawCustomer(); drawStaff();
    var tip = T.stage === 'redeem' && T.scanned ? 'The card is full. Redeem the treat, then serve it.' : TIPS[T.stage];
    tipEl.innerHTML = esc(tip) + (T.joined && !ready() ? ' <button type="button" class="dc-link" data-skip>Skip ahead: fill the card</button>' : '');
    drawPass(); T.lastNew = false;
  }

  custEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-c]'); if (!b) return;
    var c = b.getAttribute('data-c');
    if (c === 'join') { T.joined = true; T.redeemed = 0; setStage('show'); }
    if (c === 'show') { newCode(); T.redeemed = 0; setStage(ready() ? 'redeem' : 'scan'); tick(); }
    if (c === 'hide') { T.code = null; setStage('show'); }
    draw();
  });
  staffEl.addEventListener('click', function (e) {
    var b = e.target.closest('[data-s]'); if (!b) return;
    var s = b.getAttribute('data-s');
    if (s === 'scan') { T.scanned = true; T.code = null; T.staffMsg = ''; setStage(ready() ? 'redeem' : 'stamp'); }
    if (s === 'stamp') {
      T.stamps += 1; T.lastNew = true;
      T.staffMsg = '✓ Stamp added. ' + (ready() ? 'Jamie’s card is full.' : (T.required - T.stamps) + ' to go.');
      setStage(ready() ? 'redeem' : 'full');
    }
    if (s === 'redeem') {
      if (!window.confirm('Redeem “' + T.reward + '” for Jamie? This uses ' + T.required + ' stamps.')) return;
      T.stamps = 0; T.redeemed += 1; T.scanned = false; T.staffMsg = '';
      setStage('show');
    }
    if (s === 'next') { T.scanned = false; T.staffMsg = ''; setStage(T.joined ? (ready() ? 'redeem' : 'show') : 'join'); }
    draw();
  });
  tipEl.addEventListener('click', function (e) {
    if (!e.target.closest('[data-skip]')) return;
    T.stamps = T.required; T.lastNew = true; T.scanned = false; T.staffMsg = ''; T.code = null;
    setStage('redeem'); draw();
  });
  function tick() {
    clearInterval(timer);
    timer = setInterval(function () {
      if (!T.code) return clearInterval(timer);
      if (Date.now() >= T.codeExp) newCode();      // the app refreshes the code
      if (!$('#panel-treats').hidden && !document.hidden) drawCustomer();
    }, 1000);
  }

  /* rules */
  var reqIn = $('#t-req'), rewardIn = $('#t-reward');
  reqIn.addEventListener('input', function () { T.required = +reqIn.value; $('[data-req-out]').textContent = T.required; if (T.joined) setStage(ready() ? 'redeem' : T.stage === 'redeem' ? 'show' : T.stage); draw(); });
  rewardIn.addEventListener('input', function () { T.reward = rewardIn.value.trim() || 'Any drink'; draw(); });
  $('[data-swatches]').innerHTML = SWATCHES.map(function (s, i) {
    return '<label class="dm-swatch"><input type="radio" name="sw" value="' + i + '"' + (i === 0 ? ' checked' : '') + '><span data-bg="' + s.bg + '" data-fg="' + s.fg + '">Aa</span>' + s.name + '</label>';
  }).join('');
  P.paint($('[data-swatches]'));
  $('[data-swatches]').addEventListener('change', function (e) { T.colours = +e.target.value; draw(); });

  /* wallet pass */
  function drawPass() {
    var el = $('[data-pass]'), sw = SWATCHES[T.colours];
    el.innerHTML = P.pass({ cafe: 'Halfway Coffee', stamps: T.stamps, required: T.required, reward: T.reward, bg: sw.bg, fg: sw.fg, member: 'Jamie R.' });
    P.paint(el);
  }

  /* example analytics */
  (function () {
    var weeks = [38, 44, 41, 52, 49, 58, 61, 57];
    var max = Math.max.apply(null, weeks);
    var el = $('[data-analytics]');
    el.innerHTML = '<dl class="dm-kpis"><div><dt>Members</dt><dd>214</dd></div><div><dt>Stamps, last 28 days</dt><dd>237</dd></div><div><dt>Treats redeemed</dt><dd>26</dd></div><div><dt>Came back within 30 days</dt><dd>64%</dd></div></dl>' +
      '<figure class="dm-chart"><figcaption>Stamps per week, last 8 weeks</figcaption><div class="dm-bars" aria-hidden="true">' +
      weeks.map(function (w) { return '<span data-h="' + Math.round(w / max * 100) + '"><i>' + w + '</i></span>'; }).join('') + '</div>' +
      '<table class="visually-hidden"><thead><tr><th>Week</th><th>Stamps</th></tr></thead><tbody>' + weeks.map(function (w, i) { return '<tr><td>Week ' + (i + 1) + '</td><td>' + w + '</td></tr>'; }).join('') + '</tbody></table></figure>';
    $$('[data-h]', el).forEach(function (b) { b.style.height = b.getAttribute('data-h') + '%'; });
  })();

  setStage('join'); draw();
})();
