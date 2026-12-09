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

  /* ===================================================== 01 PROFILE
     The real editor (CupdProfileForm), with saving and uploads kept in
     this page. Uploaded photos become blob: URLs only this tab can see. */
  var F = window.CupdProfileForm;
  var sample = S.profile();
  var live = F.toFields(F.toWork(sample.owner)), media = sample.media.slice(), mid = 0;
  var phone = $('[data-phone]'), stateEl = $('[data-state]');
  var pubBtn = $('[data-publish]'), discardBtn = $('[data-discard]');
  var form;
  function view() { return { cafe_name: sample.cafe_name, cafe_address: sample.cafe_address, claimed: true, stats: sample.stats, owner: form ? form.get() : live, media: media }; }
  function drawPhone() {
    phone.innerHTML = P.cafe(view(), { label: 'Live preview of Cupd Café in the Cupd. app' });
    P.paint(phone);
  }
  function changed() {
    var dirty = JSON.stringify(form.get()) !== JSON.stringify(live), bad = Object.keys(form.errors()).length;
    stateEl.textContent = bad ? 'Fix the highlighted ' + (bad === 1 ? 'field' : 'fields') + ' to save' : dirty ? 'Unsaved changes' : 'Everything is live';
    stateEl.classList.toggle('is-draft', dirty);
    pubBtn.disabled = !dirty || bad > 0; discardBtn.disabled = !dirty;
    drawPhone();
  }
  function addMedia(kind, url, caption, name) {
    if (kind === 'cover' || kind === 'logo') media = media.filter(function (m) { return m.kind !== kind; });
    var group = kind === 'gallery' ? ['gallery'] : ['menu_image', 'menu_pdf'];
    media.push({ media_id: 'demo-' + (++mid), kind: kind, url: url, caption: caption || null, file_name: name || null,
      sort: media.filter(function (m) { return group.indexOf(m.kind) !== -1; }).length + 1 });
    form.setMedia(media); drawPhone();
  }
  form = F.create($('[data-pform]'), {
    fields: live, media: media, samples: S.photos,
    onChange: changed,
    upload: function (kind, pr) {
      addMedia(kind, kind === 'menu_pdf' ? null : URL.createObjectURL(pr.blob), kind === 'menu_pdf' ? (pr.name || 'Menu').replace(/\.pdf$/i, '') : null, pr.name);
      return Promise.resolve({ ok: true });
    },
    useSample: function (kind, ph) { addMedia(kind, ph.url, kind === 'gallery' ? ph.label : null); },
    remove: function (id) { media = media.filter(function (m) { return m.media_id !== id; }); form.setMedia(media); drawPhone(); },
    caption: function (id, text) { media.forEach(function (m) { if (m.media_id === id) m.caption = text; }); drawPhone(); },
    move: function (id, dir) {
      var m = media.filter(function (x) { return x.media_id === id; })[0]; if (!m) return;
      var group = m.kind === 'gallery' ? ['gallery'] : ['menu_image', 'menu_pdf'];
      var list = media.filter(function (x) { return group.indexOf(x.kind) !== -1; }).sort(function (a, c) { return a.sort - c.sort; });
      var i = list.indexOf(m), j = i + dir; if (j < 0 || j >= list.length) return;
      list.splice(i, 1); list.splice(j, 0, m); list.forEach(function (x, n) { x.sort = n + 1; });
      form.setMedia(media); drawPhone();
    },
  });
  pubBtn.addEventListener('click', function () { live = form.get(); changed(); stateEl.textContent = 'Saved · in the real app this is live now'; });
  discardBtn.addEventListener('click', function () { form.set(live); changed(); });
  changed();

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
    return P.card({ cafe: 'Cupd Café', stamps: T.stamps, required: T.required, reward: T.reward, bg: sw.bg, fg: sw.fg, justStamped: T.lastNew && !still });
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
    var h = '<div class="dc-app"><div class="dc-bar"><span>‹ Cupd Café</span></div>';
    if (!T.joined) {
      h += '<div class="dc-body"><p class="dc-k">Cupd. Treats at this café</p><h4 class="dc-h">Collect a stamp with every visit.</h4>' +
        '<p class="dc-p">' + T.required + ' stamps → ' + esc(T.reward.toLowerCase()) + '. Free for customers.</p>' +
        '<button type="button" class="dc-btn" data-c="join">Join Cupd Café’s Treats</button></div>';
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
    var h = '<div class="ds-app"><div class="ds-bar"><b>Cupd. Business</b><span>Cupd Café · Market Street</span></div>';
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
    if (!el) return;
    el.innerHTML = P.pass({ cafe: 'Cupd Café', stamps: T.stamps, required: T.required, reward: T.reward, bg: sw.bg, fg: sw.fg, member: 'Jamie R.' });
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
