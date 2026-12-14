/* Cupd. Treats page: two demos.
     [data-ea-demo]  the customer card, drawn like the Cupd. app's rewards screen
     [data-td]       the café dashboard: card rules, counter, analytics, team
   Everything runs in this page. Nothing is saved, sent or stored: no network
   calls, no cookies, no localStorage. Cafés, people and figures are fictional.
   Rules follow the Treats contract: 2–50 stamps per reward, a stamp limit per
   visit, a pause between scans, a daily cap, a customer code that changes
   every minute and works once, reversals with a reason, and customers shown
   by a card number (#K7M2Q9) everywhere except during a live scan. */
(function () {
  'use strict';
  var P = window.CupdPreview;
  if (!P) return;
  var esc = P.esc;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function later(ms) { return new Promise(function (r) { setTimeout(r, reduce ? 0 : ms); }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function code6() { var n = Math.floor(100000 + Math.random() * 900000); return String(n).slice(0, 3) + ' ' + String(n).slice(3); }
  function qr(text) { return window.CupdQR ? window.CupdQR.svg(text, { margin: 0, alt: 'Example code, not a real Cupd. code' }) : ''; }

  /* ===================================================================
     Customer demo
     =================================================================== */
  var box = $('[data-ea-demo]');
  if (box) {
    var phone = $('[data-ea-phone]', box), stepEl = $('[data-ea-step]', box);
    var next = $('[data-ea-next]', box), reset = $('[data-ea-reset]', box);
    var CARDS0 = [
      { id: 'cupd', cafe: 'Cupd Café', addr: 'Quay Street', stamps: 5, required: 8, reward: 'any drink' },
      { id: 'fern', cafe: 'Little Fern', addr: 'Botanic Avenue', stamps: 7, required: 10, reward: 'a pastry' },
      { id: 'north', cafe: 'North Pour', addr: 'Ormeau Road', stamps: 2, required: 6, reward: 'a bag of beans' },
    ];
    var s;
    var start = function () {
      s = { view: 'list', cards: CARDS0.map(function (c) { return Object.assign({}, c); }), code: code6(), left: 60, flash: '', redeemed: false, busy: false };
    };
    var cur = function () { return s.cards[0]; };
    var track = function (c) {
      var pct = Math.round(Math.min(c.stamps, c.required) / c.required * 20) * 5;
      return '<div class="ea-track"><i class="ea-fill ea-w' + pct + '"></i></div>';
    };
    var listView = function () {
      return '<div class="ea-app"><p class="ea-app-kicker">Cupd.</p><p class="ea-app-title">rewards.</p>' +
        '<p class="ea-app-sub">your coffee loyalty, café by café.</p>' +
        s.cards.map(function (c, i) {
          var ready = c.stamps >= c.required;
          return '<div class="ea-app-card' + (ready ? ' is-ready' : '') + (i === 0 ? ' is-first' : '') + '">' +
            '<div class="ea-app-top"><div><b>' + esc(c.cafe) + '</b><small>' + esc(c.addr) + '</small></div><span>' + Math.min(c.stamps, c.required) + '/' + c.required + '</span></div>' +
            track(c) + '<p class="ea-app-reward">' + esc(c.reward) + '</p>' +
            '<p class="ea-app-left">' + (ready ? 'reward unlocked. ☕' : (c.required - c.stamps === 1 ? '1 more stamp.' : (c.required - c.stamps) + ' more stamps.')) + '</p></div>';
        }).join('') + '<p class="ea-app-foot">example cafés · simulated</p></div>';
    };
    var dots = function (c) {
      var h = '';
      for (var i = 0; i < c.required; i++) h += '<i class="' + (i < c.stamps ? 'on' : '') + (s.flash === 'stamp' && i === c.stamps - 1 ? ' new' : '') + '"></i>';
      return '<div class="ea-dots ea-n' + c.required + '">' + h + '</div>';
    };
    var cardView = function () {
      var c = cur(), ready = c.stamps >= c.required;
      return '<div class="ea-app ea-app-detail">' +
        '<p class="ea-app-back">← back</p>' +
        '<p class="ea-app-kicker">Cupd. Treats</p>' +
        '<p class="ea-app-cafe">' + esc(c.cafe) + '</p><p class="ea-app-addr">' + esc(c.addr) + '</p>' +
        '<div class="ea-app-count"><b>' + Math.min(c.stamps, c.required) + '</b><span>/' + c.required + '</span></div>' +
        dots(c) +
        (s.redeemed
          ? '<div class="ea-app-unlocked is-done"><p class="ea-app-u1">enjoy. ☕</p><p>' + esc(c.reward) + ' redeemed at ' + esc(c.cafe) + '. your card has started again.</p></div>'
          : ready
            ? '<div class="ea-app-unlocked' + (s.flash === 'ready' ? ' is-new' : '') + '"><p class="ea-app-u1">reward unlocked. ☕</p><p>show this code to the café when you redeem it.</p></div>'
            : '<p class="ea-app-left">' + (c.required - c.stamps === 1 ? '1 more stamp' : (c.required - c.stamps) + ' more stamps') + ' for ' + esc(c.reward) + '.</p>') +
        '<div class="ea-code' + (s.flash === 'scan' ? ' is-scanning' : '') + '">' +
          '<div class="ea-qr">' + qr('CUPD-DEMO-' + s.code.replace(' ', '')) + '</div>' +
          '<p class="ea-code-n">' + s.code + '</p>' +
          '<p class="ea-code-t">new code in 0:' + pad(s.left % 60) + ' · works once</p>' +
        '</div>' +
        '<p class="ea-app-foot">example café · not a real code</p></div>';
    };
    var describe = function () {
      var c = cur();
      if (s.view === 'list') return 'Example rewards screen with three café cards. Cupd Café ' + c.stamps + ' of ' + c.required + ' stamps.';
      if (s.redeemed) return 'Reward redeemed. The Cupd Café card has started again.';
      return 'Cupd Café card, ' + Math.min(c.stamps, c.required) + ' of ' + c.required + ' stamps' + (c.stamps >= c.required ? ', reward unlocked' : '') + ', with an example code.';
    };
    var draw = function () {
      phone.innerHTML = '<div class="cp-phone ea-device" role="img" aria-label="' + esc(describe()) + '"><div class="cp-screen" aria-hidden="true">' +
        '<div class="cp-status"><span>9:41</span><span class="cp-status-r">▮▮▮ ◔</span></div>' +
        '<div class="cp-scroll ea-scroll">' + (s.view === 'list' ? listView() : cardView()) + '</div></div></div>';
      var c = cur(), ready = c.stamps >= c.required;
      reset.hidden = s.view === 'list' && !s.redeemed && c.stamps === CARDS0[0].stamps;
      if (s.view === 'list') next.textContent = 'Open Cupd Café’s card';
      else if (s.redeemed) next.textContent = 'Back to your cards';
      else if (ready) next.textContent = 'Redeem at the counter';
      else next.textContent = 'Barista scans your code';
      next.disabled = s.busy;
    };
    var say = function (t) { stepEl.textContent = t; };
    var tick = function () {
      if (document.hidden || s.view !== 'card') return;
      s.left -= 1;
      var fresh = false;
      if (s.left <= 0) { s.left = 60; s.code = code6(); fresh = true; }
      var t = $('.ea-code-t', phone), n = $('.ea-code-n', phone), q = $('.ea-qr', phone);
      if (t) t.textContent = 'new code in 0:' + pad(s.left % 60) + ' · works once';
      if (fresh && n) { n.textContent = s.code; q.innerHTML = qr('CUPD-DEMO-' + s.code.replace(' ', '')); }
    };
    next.addEventListener('click', function () {
      if (s.busy) return;
      var c = cur();
      if (s.view === 'list') {
        s.view = 'card'; s.flash = ''; draw();
        say('This is your code. At the till, the barista scans it.');
        return;
      }
      if (s.redeemed) { s.view = 'list'; s.redeemed = false; s.flash = ''; draw(); say('Back to your cards. Each café keeps its own.'); return; }
      if (c.stamps >= c.required) {
        s.busy = true; s.flash = 'scan'; draw();
        later(700).then(function () {
          c.stamps = 0; s.redeemed = true; s.busy = false; s.flash = ''; s.code = code6(); s.left = 60; draw();
          say('Redeemed. In this demo nothing real was issued. The card starts again.');
          next.focus();
        });
        return;
      }
      s.busy = true; s.flash = 'scan'; draw();
      say('Scanning…');
      later(650).then(function () {
        c.stamps += 1; s.code = code6(); s.left = 60; s.busy = false;
        s.flash = c.stamps >= c.required ? 'ready' : 'stamp';
        draw();
        say(c.stamps >= c.required ? 'Card full. Your treat is ready: show your code to redeem it.'
          : 'Stamp added. The code has changed, so it can’t be used twice. ' + (c.required - c.stamps) + ' to go.');
        next.focus();
      });
    });
    reset.addEventListener('click', function () { start(); draw(); say('Tap the button to try a Cupd. Treats card.'); next.focus(); });
    start(); draw();
    setInterval(tick, 1000);
  }

  /* ===================================================================
     Café dashboard demo
     =================================================================== */
  var td = $('[data-td]');
  if (!td) return;

  var ROLES = {
    owner: { tabs: ['card', 'counter', 'insights', 'team'], note: 'Owners set up the card, see analytics and manage the team. They can also stamp and redeem.' },
    editor: { tabs: [], note: 'Editors look after the café profile: text, photos, menus and hours. They don’t see Treats or billing.' },
    staff: { tabs: ['counter'], note: 'Treats Staff scan, stamp and redeem, and see their own recent stamps. Nothing else.' },
  };
  var CUSTOMERS = [
    { name: 'Jamie R.', ref: 'K7M2Q9', stamps: 6 },
    { name: 'Sam O.', ref: 'X4TR8P', stamps: 8 },
    { name: 'Priya K.', ref: 'H2NB6W', stamps: 0, fresh: true },
  ];
  var D;
  var clock = 12 * 60 + 4;
  function startTd() {
    D = {
      role: 'owner', tab: 'card',
      prog: { reward: 'Any drink', required: 8, perVisit: 1, cooldown: 10, cap: 5, terms: 'Any hot drink' },
      saved: false,
      people: CUSTOMERS.map(function (c) { return Object.assign({ visit: 0, stampedThisSession: false }, c); }),
      next: 0, scan: null, scanning: false,
      log: [],
      kpi: { members: 214, fresh: 14, active: 48, ready: 9, redeemed: 11, stamps: 302 },
      msg: '',
    };
  }
  function now() { clock += 1; return pad(Math.floor(clock / 60) % 24) + ':' + pad(clock % 60); }
  function panel(k) { return $('[data-td-panel="' + k + '"]', td); }

  /* ---- Card and rewards (owner) ---- */
  function num(id, name, label, v, min, max) {
    return '<div class="tw-field"><label for="' + id + '">' + label + '</label><input id="' + id + '" name="' + name + '" type="number" inputmode="numeric" min="' + min + '" max="' + max + '" value="' + v + '"></div>';
  }
  function drawCardPreview() {
    var el = $('[data-td-cardprev]', td); if (!el) return;
    var p = D.prog;
    el.innerHTML = P.card({ cafe: 'Cupd Café', stamps: Math.min(3, p.required), required: p.required, reward: p.reward || 'Reward', bg: '#111111', fg: '#F5F1E8' }) +
      '<p class="td-cap">' + esc(p.terms || 'Any purchase') + ' · ' + p.perVisit + ' per visit · ' + (p.cooldown ? p.cooldown + ' min between scans · ' : '') + 'up to ' + p.cap + ' a day</p>';
    P.paint(el);
  }
  function drawCard() {
    var p = D.prog;
    panel('card').innerHTML =
      '<div class="td-split"><form class="td-form" data-td-form novalidate>' +
        '<div class="tw-field"><label for="td-reward">Reward</label><input id="td-reward" name="reward" maxlength="40" value="' + esc(p.reward) + '"></div>' +
        '<div class="tw-field"><label for="td-terms">What earns a stamp</label><input id="td-terms" name="terms" maxlength="60" value="' + esc(p.terms) + '"></div>' +
        '<div class="td-nums">' +
          num('td-req', 'required', 'Stamps for the reward', p.required, 2, 50) +
          num('td-visit', 'perVisit', 'Stamps per visit', p.perVisit, 1, 5) +
          num('td-cool', 'cooldown', 'Minutes between scans', p.cooldown, 0, 120) +
          num('td-cap', 'cap', 'Stamps per day', p.cap, 1, 20) +
        '</div>' +
        '<p class="td-hint">Your card shows your café’s name and logo from your Cupd. profile, so every card looks at home in the app.</p>' +
        '<div class="td-save"><button class="btn" type="submit">Save card</button><span class="td-saved" aria-live="polite">' + (D.saved ? 'Saved in this demo only.' : '') + '</span></div>' +
      '</form>' +
      '<div class="td-preview"><p class="td-label">How customers see it</p><div data-td-cardprev></div></div></div>';
    drawCardPreview();
  }
  td.addEventListener('input', function (e) {
    if (!e.target.closest('[data-td-form]')) return;
    var k = e.target.name, v = e.target.value;
    if (k === 'reward' || k === 'terms') D.prog[k] = v.replace(/\s+/g, ' ').slice(0, k === 'reward' ? 40 : 60);
    else {
      var n = parseInt(v, 10);
      if (isNaN(n)) return;
      D.prog[k] = Math.max(+e.target.min, Math.min(+e.target.max, n));
    }
    D.saved = false; $('.td-saved', td).textContent = '';
    drawCardPreview();
  });
  td.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-td-form]'); if (!f) return;
    e.preventDefault();
    if (!D.prog.reward.trim()) { D.prog.reward = 'Any drink'; f.elements.reward.value = D.prog.reward; }
    $$('input[type="number"]', f).forEach(function (i) { i.value = D.prog[i.name]; });
    drawCardPreview();
    D.saved = true; $('.td-saved', td).textContent = 'Saved in this demo only.';
  });

  /* ---- Counter (owner, Treats Staff) ---- */
  function drawCounter() {
    var c = D.scan, p = D.prog, h = '<div class="td-split td-counter"><div class="td-scanner">';
    if (!c) {
      h += '<div class="td-view' + (D.scanning ? ' is-scanning' : '') + '"><span class="td-corners" aria-hidden="true"></span><p>' + (D.scanning ? 'Reading code…' : 'Point the camera at the customer’s code') + '</p></div>' +
        '<button class="btn" type="button" data-td-act="scan"' + (D.scanning ? ' disabled' : '') + '>Scan a customer’s code</button>' +
        '<p class="td-hint">The scan is simulated. Each tap scans the next example customer.</p>';
    } else {
      var ready = c.stamps >= p.required, limit = c.visit >= p.perVisit, cool = c.stampedThisSession && c.visit === 0;
      var why = ready ? 'Reward ready.' : limit ? 'Limit reached: ' + p.perVisit + ' stamp' + (p.perVisit > 1 ? 's' : '') + ' per visit.'
        : cool && p.cooldown ? 'Stamped a moment ago. Next stamp allowed in ' + p.cooldown + ' minutes.' : '';
      if (!p.cooldown) cool = false;
      h += '<div class="td-who"><span class="td-avatar" aria-hidden="true">' + esc(c.name.charAt(0)) + '</span><div><b>' + esc(c.name) + '</b><small>card #' + c.ref + (c.fresh ? ' · joined today' : '') + '</small></div></div>' +
        P.card({ cafe: 'Cupd Café', stamps: Math.min(c.stamps, p.required), required: p.required, reward: p.reward, bg: '#111111', fg: '#F5F1E8', justStamped: c.just }) +
        '<div class="td-acts">' +
          (ready ? '<button class="btn" type="button" data-td-act="redeem">Redeem: ' + esc(p.reward) + '</button>'
                 : '<button class="btn" type="button" data-td-act="stamp"' + (limit || cool ? ' disabled' : '') + '>Add a stamp</button>') +
          '<button class="btn btn-ghost" type="button" data-td-act="done">Done</button>' +
        '</div>' +
        '<p class="td-msg" aria-live="polite">' + esc(D.msg || why) + '</p>';
    }
    h += '</div><div class="td-log"><p class="td-label">Recent activity</p>';
    h += D.log.length ? '<ul>' + D.log.slice(0, 6).map(function (x, i) {
      return '<li class="' + (x.undone ? 'is-undone' : '') + '"><span>' + x.at + '</span><b>' + esc(x.what) + '</b><span>#' + x.ref + '</span><span>' + (x.undone ? 'reversed: ' + esc(x.undone) : 'you') + '</span>' +
        (!x.undone && x.kind === 'stamp' && i === 0 ? '<span class="td-undo"><select aria-label="Reason for reversing" data-td-reason><option>Stamped by mistake</option><option>Wrong customer</option><option>Other</option></select><button type="button" class="td-linkbtn" data-td-act="undo">Reverse</button></span>' : '') + '</li>';
    }).join('') + '</ul>' : '<p class="td-hint">Nothing yet. Scan a code to start.</p>';
    h += '<p class="td-hint">Outside a live scan, customers appear only as a card number like #K7M2Q9. No names in reports or exports.</p></div></div>';
    panel('counter').innerHTML = h;
    P.paint(panel('counter'));
  }
  function counterAct(act) {
    var c = D.scan, p = D.prog;
    D.msg = '';
    if (act === 'scan') {
      D.scanning = true; drawCounter();
      later(800).then(function () {
        D.scanning = false;
        var person = D.people[D.next % D.people.length]; D.next += 1;
        person.visit = 0; person.just = false;
        D.scan = person; drawCounter();
        var b = $('[data-td-act="stamp"]:not([disabled]), [data-td-act="redeem"], [data-td-act="done"]', td); if (b) b.focus();
      });
      return;
    }
    if (act === 'stamp' && c) {
      c.stamps += 1; c.visit += 1; c.just = true; c.stampedThisSession = true;
      D.kpi.stamps += 1; if (c.fresh && c.stamps === 1) D.kpi.active += 1;
      if (c.stamps >= p.required) D.kpi.ready += 1;
      D.log.unshift({ at: now(), kind: 'stamp', what: 'Stamp', ref: c.ref, person: c });
      D.msg = c.stamps >= p.required ? 'Card full. Reward ready.' : 'Stamp added.';
    }
    if (act === 'redeem' && c) {
      c.stamps = Math.max(0, c.stamps - p.required); c.just = false;
      D.kpi.redeemed += 1; D.kpi.ready = Math.max(0, D.kpi.ready - 1);
      D.log.unshift({ at: now(), kind: 'redeem', what: 'Redeemed ' + p.reward.toLowerCase(), ref: c.ref, person: c });
      D.msg = 'Redeemed. Nothing real was issued in this demo.';
    }
    if (act === 'undo') {
      var x = D.log[0], why = $('[data-td-reason]', td);
      if (x && x.kind === 'stamp' && !x.undone) {
        x.undone = why ? why.value.toLowerCase() : 'stamped by mistake';
        if (x.person.stamps >= p.required) D.kpi.ready = Math.max(0, D.kpi.ready - 1);
        x.person.stamps = Math.max(0, x.person.stamps - 1); x.person.visit = Math.max(0, x.person.visit - 1); x.person.just = false;
        D.kpi.stamps -= 1;
        D.msg = 'Stamp reversed. The reason is kept in the log.';
      }
    }
    if (act === 'done') { if (c) c.just = false; D.scan = null; }
    drawCounter();
    var el = $(act === 'done' ? '[data-td-act="scan"]' : '[data-td-act="stamp"]:not([disabled]), [data-td-act="redeem"], [data-td-act="done"]', panel('counter'));
    if (el) el.focus();
  }

  /* ---- Analytics (owner) ---- */
  function kp(l, v) { return '<div><dt>' + l + '</dt><dd>' + v + '</dd></div>'; }
  function drawInsights() {
    var k = D.kpi, bands = [['0–24%', 40], ['25–49%', 30], ['50–74%', 25], ['75–99%', 16], ['Reward ready', k.ready]];
    var max = Math.max.apply(null, bands.map(function (b) { return b[1]; }));
    panel('insights').innerHTML =
      '<p class="td-label">Last 28 days · example figures</p>' +
      '<dl class="dm-kpis td-kpis">' +
        kp('Members', k.members) + kp('New members', k.fresh) + kp('Came back', k.active) +
        kp('Stamps', k.stamps) + kp('Rewards redeemed', k.redeemed) + kp('Rewards ready', k.ready) +
      '</dl>' +
      '<figure class="td-bands"><figcaption class="td-label">How full members’ cards are</figcaption><ul>' +
        bands.map(function (b) { return '<li><span>' + b[0] + '</span><i class="td-bar td-w' + Math.round(b[1] / max * 20) * 5 + '"></i><b>' + b[1] + '</b></li>'; }).join('') +
      '</ul></figure>' +
      '<p class="td-hint">Totals only, never individual customers. Stamps and redemptions from the Counter tab are added as you try them.</p>';
  }

  /* ---- Team (owner) ---- */
  function drawTeam() {
    panel('team').innerHTML =
      '<div class="cmp-wrap"><table class="td-team"><caption class="td-label">Cupd Café team · example</caption><thead><tr><th scope="col">Person</th><th scope="col">Role</th><th scope="col">Can</th></tr></thead><tbody>' +
      '<tr><th scope="row">You</th><td>Owner</td><td>Everything: the card, analytics, team and billing</td></tr>' +
      '<tr><th scope="row">Rowan</th><td>Editor</td><td>Café profile: text, photos, menus and hours</td></tr>' +
      '<tr><th scope="row">Tom</th><td>Treats Staff</td><td>Scan, stamp, redeem, reverse their own stamps</td></tr>' +
      '<tr><th scope="row">Ellie</th><td>Treats Staff</td><td>Scan, stamp, redeem, reverse their own stamps</td></tr>' +
      '</tbody></table></div>' +
      '<p class="td-hint">Everyone signs in with their own Cupd. account, and roles are per café. Up to 3 owners and 2 editors, and as many Treats Staff as you need. Removing someone takes effect straight away.</p>';
  }

  /* ---- Editor ---- */
  function drawEditor() {
    panel('editor').innerHTML = '<div class="td-editor"><p>Signed in as an <b>Editor</b>, you’d see the café profile editor here, not Treats.</p>' +
      '<a class="text-link" href="/cafes/demo/"><span>Try the profile editor</span> <span aria-hidden="true">→</span></a></div>';
  }

  /* ---- Tabs and roles ---- */
  var DRAW = { card: drawCard, counter: drawCounter, insights: drawInsights, team: drawTeam };
  function show() {
    var r = ROLES[D.role];
    if (r.tabs.indexOf(D.tab) === -1) D.tab = r.tabs[0] || null;
    $('[data-td-role-note]', td).textContent = r.note;
    $$('[data-td-tab]', td).forEach(function (b) {
      var k = b.getAttribute('data-td-tab'), on = k === D.tab;
      b.hidden = r.tabs.indexOf(k) === -1;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    $('.td-tabs', td).hidden = !r.tabs.length;
    $$('[data-td-panel]', td).forEach(function (p) { p.hidden = true; });
    if (D.tab) { panel(D.tab).hidden = false; DRAW[D.tab](); }
    else { panel('editor').hidden = false; drawEditor(); }
  }
  td.addEventListener('change', function (e) {
    if (e.target.name === 'td-role') { D.role = e.target.value; D.scan = null; show(); }
  });
  td.addEventListener('click', function (e) {
    var t = e.target.closest('[data-td-tab]');
    if (t) { D.tab = t.getAttribute('data-td-tab'); show(); t.focus(); return; }
    var a = e.target.closest('[data-td-act]');
    if (a && !a.disabled) counterAct(a.getAttribute('data-td-act'));
  });
  $('.td-tabs', td).addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var tabs = $$('[data-td-tab]:not([hidden])', td), i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    var n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    D.tab = n.getAttribute('data-td-tab'); show(); n.focus(); e.preventDefault();
  });
  startTd(); show();
})();
