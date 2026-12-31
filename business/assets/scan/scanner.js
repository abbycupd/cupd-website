/* ==========================================================================
   Cupd. Business: staff scanner
   --------------------------------------------------------------------------
   Speed first. One screen, camera always ready, two taps from customer to
   stamp. Reading a code never stamps on its own: it only asks the backend
   for this café's balance. Stamping and redeeming each need a tap, and
   every action is validated by the backend (CupdBizService).

   Two kinds of customer code: the 60-second code in the Cupd. app (QR or
   8 digits), and the universal Cupd. code, CUPD:U1 plus 20 characters, the
   same in the app and on the Wallet pass. The universal code only adds
   stamps. A customer new to the café, and every treat taken with the
   universal code, are confirmed by the customer on their own phone: the
   scanner asks, then waits for the answer.

   Decoding: BarcodeDetector where the browser has it (Chrome on Android),
   otherwise jsQR in a Web Worker (iOS Safari). ?decoder=jsqr forces jsQR.
   No customer data is stored on the device; only the chosen location id.
   ========================================================================== */
(function () {
  'use strict';

  var S = window.CupdBizService;
  var LOC_KEY = 'cupd-biz-scan-location';
  var CAM_KEY = 'cupd-biz-camera-ok';
  var DUP_MS = 5000;
  var AUTO_NEXT_MS = 4000;
  var POLL_MS = 1500;
  var UNIVERSAL_QR = /^CUPD:U1:[0-9A-HJKMNP-TV-Z]{20}$/i;

  var $ = function (id) { return document.getElementById(id); };
  var root = $('sc'), video = $('sc-video'), sheet = $('sc-sheet'), scrim = $('sc-scrim'), confirmEl = $('sc-confirm');
  var params = new URLSearchParams(location.search);

  var st = {
    me: null, locations: [], location: null,
    stream: null, track: null, detector: null, worker: null, workerBusy: false, frameId: 0,
    scanning: false, busy: false, lastCode: null, lastAt: 0,
    result: null, wake: null, timer: null, autoTimer: null, torch: false,
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function setState(s) { root.setAttribute('data-state', s); }
  function say(t) { var l = $('sc-live'); l.textContent = ''; setTimeout(function () { l.textContent = t; }, 30); }
  /* The universal code as typed: any case, dashes and spaces ignored, O→0,
     I/L→1, with or without the CUPD:U1: prefix. Null unless 20 characters. */
  function universalCode(raw) {
    var v = String(raw == null ? '' : raw).trim().toUpperCase().replace(/^CUPD:U1:/, '').replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
    return /^[0-9A-HJKMNP-TV-Z]{20}$/.test(v) ? 'CUPD:U1:' + v : null;
  }
  /* Best effort: refresh the customer's Wallet pass after a change. Never waited on. */
  function walletRefresh() {
    var c = st.result && st.result.card;
    if (c && c.card_id && S.walletNotify) S.walletNotify(c.card_id);
  }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ------------------------------------------------------------- start up */
  function boot() {
    if (S.mode === 'unavailable') return panel('not open yet.', 'Cupd. Business isn’t open yet. This scanner works only for invited cafés.', []);
    if (S.demo) {
      var bar = document.createElement('div');
      bar.className = 'sc-demo'; bar.setAttribute('role', 'note');
      bar.innerHTML = '<span><b>Demo</b> · fictional café · nothing leaves this tab</span> <a href="/cafes/demo/">Exit demo</a>';
      document.body.insertBefore(bar, document.body.firstChild);
    }
    if (S.protectPage) S.protectPage();
    S.ready().then(function () { return S.session(); }).then(function (r) {
      if (!r.ok || !r.user) { location.replace('/business/login/'); return; }
      return Promise.all([S.me(), S.features()]).then(function (x) {
        var me = x[0], f = x[1];
        // Café-only launch: no Treats, so no scanner. Never call the Treats functions.
        if (!(f && f.ok && f.business_loyalty === true)) { location.replace('/business/app/'); return; }
        if (!me.ok) return panel('can’t open the scanner.', S.message(me.code), [btn('sign out', signOut, 'ghost')]);
        st.me = me;
        me.businesses.forEach(function (b) {
          if (b.permissions.indexOf('loyalty.scan') === -1) return;
          st.locations.push({ id: b.location_id, name: b.name, business: b.name, business_id: b.id, treats: b.treats.state, entitled: b.treats.enabled, dashboard: b.permissions.indexOf('profile.edit') !== -1 });
        });
        if (!st.locations.some(function (l) { return l.dashboard; })) $('sc-home').setAttribute('href', '#');
        if (!st.locations.length) return panel('no café yet.', 'Your account isn’t on a café team yet. Ask the owner to invite you.', [btn('sign out', signOut, 'ghost')]);
        var saved = localStorage.getItem(LOC_KEY);
        st.location = st.locations.filter(function (l) { return l.id === saved; })[0] || (st.locations.length === 1 ? st.locations[0] : null);
        renderLocation();
        if (!st.location) return pickLocation(true);
        startCamera(false);
      });
    });
    network();
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    document.addEventListener('visibilitychange', function () { if (document.hidden) stopCamera(); else if (st.location && root.getAttribute('data-state') === 'scanning') startCamera(false); });
    $('sc-loc').addEventListener('click', function () { pickLocation(false); });
    $('sc-manual').addEventListener('click', manualEntry);
    $('sc-menu').addEventListener('click', menu);
    $('sc-torch').addEventListener('click', toggleTorch);
    scrim.addEventListener('click', function () { if (!st.busy && sheet.getAttribute('data-kind') !== 'result') closeSheet(true); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden && !st.busy) closeSheet(true); });
  }

  function network() {
    var on = navigator.onLine !== false;
    var n = $('sc-net');
    n.classList.toggle('off', !on);
    n.lastElementChild.textContent = on ? 'online' : 'offline';
    root.classList.toggle('is-offline', !on);
    $('sc-hint').textContent = on ? 'point at the customer’s Cupd. code' : 'you’re offline. stamps can’t be added until you’re back online.';
  }

  function renderLocation() {
    $('sc-loc-name').textContent = st.location ? st.location.name + (businessCount() > 1 ? ' · ' + st.location.business : '') : 'choose location';
    $('sc-loc').hidden = st.locations.length < 2 && !!st.location;
  }
  function businessCount() { var s = {}; st.locations.forEach(function (l) { s[l.business_id] = 1; }); return Object.keys(s).length; }

  /* --------------------------------------------------------------- camera */
  function panel(title, text, actions) {
    stopCamera();
    setState('panel');
    $('sc-panel').hidden = false;
    $('sc-panel-title').textContent = title;
    $('sc-panel-text').textContent = text;
    var a = $('sc-panel-actions'); a.innerHTML = '';
    actions.forEach(function (b) { a.appendChild(b); });
    var first = a.querySelector('button'); if (first) first.focus();
  }
  function btn(label, fn, kind) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'sc-btn' + (kind ? ' sc-btn-' + kind : ''); b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  function startCamera(fromGesture) {
    if (!st.location) return;
    if (!window.isSecureContext) return panel('camera needs a secure link.', 'Open the scanner over https to use the camera. You can still type the customer’s code.', [btn('type a code', manualEntry)]);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return panel('no camera here.', 'This browser can’t use a camera. You can type the customer’s code instead.', [btn('type a code', manualEntry)]);
    if (!fromGesture && !localStorage.getItem(CAM_KEY)) {
      return panel('scan Cupd. codes.', 'Allow the camera when asked. It’s only used while this screen is open, and nothing is recorded.', [btn('start scanning', function () { startCamera(true); }), btn('type a code instead', manualEntry, 'ghost')]);
    }
    $('sc-panel').hidden = true;
    setState('starting');
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }).then(function (stream) {
      localStorage.setItem(CAM_KEY, '1');
      st.stream = stream; st.track = stream.getVideoTracks()[0];
      video.srcObject = stream;
      return video.play().catch(function () {});
    }).then(function () {
      if (!st.stream) return;
      setupTorch();
      wake(true);
      resume();
    }).catch(function (err) {
      var name = err && err.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        localStorage.removeItem(CAM_KEY);
        return panel('camera blocked.', cameraHelp(), [btn('try again', function () { startCamera(true); }), btn('type a code', manualEntry, 'ghost')]);
      }
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return panel('no camera found.', 'We couldn’t find a camera on this device. Type the customer’s code instead.', [btn('type a code', manualEntry)]);
      if (name === 'NotReadableError') return panel('camera busy.', 'Another app is using the camera. Close it, then try again.', [btn('try again', function () { startCamera(true); }), btn('type a code', manualEntry, 'ghost')]);
      panel('camera didn’t start.', 'Try again, or type the customer’s code.', [btn('try again', function () { startCamera(true); }), btn('type a code', manualEntry, 'ghost')]);
    });
  }
  function cameraHelp() {
    var ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua)) return 'To allow it on iPhone: Settings → Safari → Camera → Allow (or tap “aA” in the address bar → Website Settings → Camera). Then come back and tap “try again”.';
    if (/Android/.test(ua)) return 'To allow it in Chrome: tap the icon left of the address → Permissions → Camera → Allow. Then tap “try again”.';
    return 'Allow camera access for this site in your browser’s settings, then tap “try again”.';
  }
  function stopCamera() {
    st.scanning = false;
    cancelAnimationFrame(st.frameId);
    if (st.stream) st.stream.getTracks().forEach(function (t) { t.stop(); });
    st.stream = null; st.track = null;
    video.srcObject = null;
    wake(false);
  }
  function setupTorch() {
    var caps = st.track && st.track.getCapabilities ? st.track.getCapabilities() : {};
    $('sc-torch').hidden = !caps.torch;
  }
  function toggleTorch() {
    if (!st.track) return;
    st.torch = !st.torch;
    st.track.applyConstraints({ advanced: [{ torch: st.torch }] }).catch(function () {});
    $('sc-torch').setAttribute('aria-pressed', String(st.torch));
  }
  function wake(on) {
    if (on && 'wakeLock' in navigator) navigator.wakeLock.request('screen').then(function (w) { st.wake = w; }).catch(function () {});
    if (!on && st.wake) { st.wake.release().catch(function () {}); st.wake = null; }
  }

  /* ------------------------------------------------------------- decoding */
  function setupDecoder() {
    if (st.detector || st.worker) return Promise.resolve();
    var force = params.get('decoder') === 'jsqr';
    if (!force && 'BarcodeDetector' in window) {
      return window.BarcodeDetector.getSupportedFormats().then(function (f) {
        if (f.indexOf('qr_code') !== -1) st.detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        else useWorker();
      }).catch(useWorker);
    }
    useWorker();
    return Promise.resolve();
  }
  function useWorker() {
    st.worker = new Worker('/business/assets/scan/scan-worker.js');
    st.worker.onmessage = function (e) { st.workerBusy = false; if (e.data.text) found(e.data.text); };
  }
  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext('2d', { willReadFrequently: true });
  var lastTick = 0;
  function tick(t) {
    if (!st.scanning) return;
    st.frameId = requestAnimationFrame(tick);
    if (t - lastTick < 110 || video.readyState < 2 || st.busy) return;
    lastTick = t;
    if (st.detector) {
      if (st.workerBusy) return;
      st.workerBusy = true;
      st.detector.detect(video).then(function (codes) { st.workerBusy = false; if (codes && codes[0]) found(codes[0].rawValue); }).catch(function () { st.workerBusy = false; });
      return;
    }
    if (!st.worker || st.workerBusy) return;
    // centre square, downscaled: faster and ignores clutter at the edges
    var vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return;
    var side = Math.min(vw, vh) * 0.82, sx = (vw - side) / 2, sy = (vh - side) / 2, out = 480;
    canvas.width = out; canvas.height = out;
    ctx.drawImage(video, sx, sy, side, side, 0, 0, out, out);
    var img = ctx.getImageData(0, 0, out, out);
    st.workerBusy = true;
    st.worker.postMessage({ id: t, data: img.data.buffer, width: out, height: out }, [img.data.buffer]);
  }
  function resume() {
    clearTimeout(st.poll);
    closeSheet(false); hideConfirm();
    setState('scanning');
    st.busy = false;
    if (!st.stream) { startCamera(false); return; }
    setupDecoder().then(function () { st.scanning = true; cancelAnimationFrame(st.frameId); st.frameId = requestAnimationFrame(tick); });
  }

  /* ------------------------------------------------------------- scanning */
  function found(text) {
    if (st.busy) return;
    var t = Date.now();
    if (text === st.lastCode && t - st.lastAt < DUP_MS) return;   // same code still in view
    st.lastCode = text; st.lastAt = t;
    buzz(30);
    lookUp(text);
  }

  function lookUp(code) {
    if (!st.location) return pickLocation(true);
    if (navigator.onLine === false) return showError('you’re offline.', S.message('network'));
    st.busy = true; st.scanning = false;
    openSheet('checking', '<p class="sc-checking" id="sc-sheet-title"><span class="sc-spin" aria-hidden="true"></span>checking code…</p>');
    var universal = UNIVERSAL_QR.test(String(code).trim());
    (universal ? S.scanUniversal(String(code).trim(), st.location.id, 'universal') : S.scan(code, st.location.id)).then(function (r) {
      st.busy = false;
      if (!r.ok && r.code === 'join_requested' && r.prompt_id) return waitForPrompt({ kind: 'join', prompt_id: r.prompt_id, customer: r.customer || {} });
      if (!r.ok && universal && r.code === 'not_available') r = { ok: false, code: 'universal_unavailable' };   // a backend without the universal code
      if (!r.ok) {
        var msg = S.message(r.code);
        if (r.hint === 'real_code_in_dev') msg = 'That’s a real Cupd. code. This development scanner only reads the fictional codes on the development codes page.';
        var head = r.code === 'cooldown_active' ? 'already stamped.' : r.code === 'treats_paused' || r.code === 'honour_period_ended' || r.code === 'not_entitled' ? 'Treats isn’t on here.' : 'can’t use this code.';
        return showError(head, msg);
      }
      st.result = r;
      renderResult();
    });
  }

  /* ---------------------------------------------------------- result sheet */
  function dots(balance, required) {
    if (required > 20) return '<p class="sc-big-count">' + balance + '<span> / ' + required + '</span></p>';
    var h = '<div class="sc-dots">';
    for (var i = 0; i < required; i++) h += '<i class="' + (i < balance ? 'on' : '') + '"></i>';
    return h + '</div>';
  }
  function nextReward(r) {
    var avail = r.rewards.filter(function (x) { return x.available; });
    if (avail.length) return { ready: true, text: 'reward ready: ' + avail.map(function (x) { return x.name; }).join(' or ') };
    var next = r.rewards[0];
    if (!next) return { ready: false, text: '' };
    var left = next.stamps_cost - r.card.balance;
    return { ready: false, text: left + (left === 1 ? ' stamp' : ' stamps') + ' to ' + next.name.toLowerCase() };
  }
  function renderResult() {
    var r = st.result;
    var nr = nextReward(r);
    var src = r.source === 'wallet_pass' || r.source === 'wallet' ? 'Treats Card' : r.source === 'manual_code' ? 'typed code' : r.kind === 'universal' ? 'Cupd. code' : 'Cupd. app';
    var allowed = r.stamped ? 0 : r.stamps_allowed_now;
    var h = '';
    h += '<div class="sc-who"><h2 id="sc-sheet-title">' + esc(r.customer.display_name) + '</h2>' +
      '<p class="sc-meta"><span>' + esc(src) + '</span>' + (r.practice ? '<span class="sc-tag">practice · not a customer</span>' : r.card.new_card ? '<span class="sc-tag">new member</span>' : '') + '<span>' + esc(st.location.name) + '</span></p></div>';
    h += '<div class="sc-card"><div class="sc-count"><strong>' + r.card.balance + '</strong> of ' + r.card.stamps_required + '</div>' + dots(r.card.balance, r.card.stamps_required) +
      '<p class="sc-next' + (nr.ready ? ' ready' : '') + '">' + esc(nr.text) + '</p></div>';
    h += '<div class="sc-actions">';
    if (r.treats_state === 'honour') {
      // contract §11.3: after Treats ends, 30 days of rewards only
      h += '<p class="sc-blocked">Treats has ended here, so no new stamps. Rewards already earned can still be redeemed' + (r.honour_until ? ' until ' + esc(new Date(r.honour_until).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })) : '') + '.</p>';
    } else if (allowed > 0) {
      h += '<button class="sc-btn sc-btn-xl" type="button" data-act="stamp" data-n="1">add stamp</button>';
      if (allowed > 1) h += '<button class="sc-btn sc-btn-xl sc-btn-ghost sc-btn-narrow" type="button" data-act="stamp" data-n="2" aria-label="add 2 stamps">+2</button>';
    } else if (r.stamped) {
      h += '<p class="sc-blocked">stamped on this scan.</p>';
    } else {
      var why = r.cooldown_seconds_remaining > 0
        ? 'stamped recently. next stamp in ' + Math.ceil(r.cooldown_seconds_remaining / 60) + ' min.'
        : 'daily stamp limit reached.';
      h += '<p class="sc-blocked">' + esc(why) + '</p>';
    }
    h += '</div>';
    if (r.eligible_purchases && allowed > 0) h += '<p class="sc-elig">counts: ' + esc(r.eligible_purchases) + '</p>';
    var avail = r.rewards.filter(function (x) { return x.available; });
    if (avail.length) {
      if (r.can_redeem) {
        h += '<div class="sc-rewards">' + avail.map(function (x) { return '<button class="sc-btn sc-btn-reward" type="button" data-act="redeem" data-reward="' + esc(x.id) + '">redeem ' + esc(x.name.toLowerCase()) + '<span>' + x.stamps_cost + ' stamps</span></button>'; }).join('') + '</div>';
      } else if (r.redeem_via === 'customer_approval' && !r.redeemed) {
        // Universal code: the customer says yes on their own phone.
        h += '<div class="sc-rewards">' + avail.map(function (x) { return '<button class="sc-btn sc-btn-reward" type="button" data-act="ask" data-reward="' + esc(x.id) + '">ask to use ' + esc(x.name.toLowerCase()) + '<span>' + x.stamps_cost + ' stamps</span></button>'; }).join('') + '</div>' +
          '<p class="sc-elig">The customer says yes on their phone. Nothing is used until they do.</p>';
      } else if (r.redeem_via === 'approval' && !r.redeemed) {
        // Treats Card at a café that opted in: the customer approves on their own phone.
        h += '<div class="sc-rewards">' + avail.map(function (x) { return '<button class="sc-btn sc-btn-reward" type="button" data-act="approve" data-reward="' + esc(x.id) + '">ask to redeem ' + esc(x.name.toLowerCase()) + '<span>' + x.stamps_cost + ' stamps</span></button>'; }).join('') + '</div>' +
          '<p class="sc-elig">The customer approves on their phone. Nothing is redeemed until they do.</p>';
      } else {
        h += '<p class="sc-note"><strong>Reward ready.</strong> To redeem, ask the customer to open their code in Cupd., then scan that.</p>';
      }
    }
    h += '<div class="sc-foot"><button class="sc-link" type="button" data-act="cancel">cancel</button><span class="sc-expiry" id="sc-expiry"></span></div>';
    openSheet('result', h);
    sheet.querySelectorAll('[data-act]').forEach(function (b) { b.addEventListener('click', act); });
    countdown(new Date(r.session_expires_at).getTime());
    var first = sheet.querySelector('[data-act="stamp"], [data-act="redeem"]');
    if (first) first.focus();
    say(r.customer.display_name + ', ' + r.card.balance + ' of ' + r.card.stamps_required + ' stamps. ' + nr.text);
  }
  function countdown(until) {
    clearInterval(st.timer);
    var el = $('sc-expiry');
    function upd() {
      var s = Math.max(0, Math.round((until - Date.now()) / 1000));
      if (el) el.textContent = 'scan expires in ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      if (s <= 0) { clearInterval(st.timer); if (sheet.getAttribute('data-kind') === 'result') showError('scan timed out.', S.message('session_expired')); }
    }
    upd(); st.timer = setInterval(upd, 1000);
  }

  function act(e) {
    var b = e.currentTarget, a = b.getAttribute('data-act');
    if (a === 'cancel') return resume();
    if (st.busy) return;
    var key = b.getAttribute('data-key') || S.newKey();   // reused if this exact action is retried
    b.setAttribute('data-key', key);
    st.busy = true;
    sheet.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
    b.setAttribute('aria-busy', 'true');
    var r = st.result;
    var call = a === 'stamp' ? (r.kind === 'universal' ? S.universalAddStamps : S.addStamps)(r.session_id, +b.getAttribute('data-n'), key)
      : a === 'ask' ? S.universalRequestRedeem(r.session_id, b.getAttribute('data-reward'), key)
      : a === 'approve' ? S.requestApproval(r.session_id, b.getAttribute('data-reward'), key)
      : S.redeem(r.session_id, b.getAttribute('data-reward'), key);
    call.then(function (res) {
      st.busy = false;
      if (!res.ok) {
        if (res.code === 'network' || res.code === 'server_error') {
          sheet.querySelectorAll('button').forEach(function (x) { x.disabled = false; });
          b.removeAttribute('aria-busy');
          return flash(S.message(res.code));
        }
        return showError(a === 'stamp' ? 'stamp not added.' : a === 'ask' ? 'treat not used.' : 'reward not redeemed.', S.message(res.code));
      }
      clearInterval(st.timer);
      if (a === 'approve') return waitForApproval(res);
      if (a === 'ask') {
        var w = r.rewards.filter(function (x) { return x.id === b.getAttribute('data-reward'); })[0];
        if (!res.duplicate && S.promptPush) S.promptPush(res.prompt_id);
        return waitForPrompt({ kind: 'redeem', prompt_id: res.prompt_id, customer: r.customer, reward: w ? w.name : null, seconds: res.expires_in_seconds || 90 });
      }
      walletRefresh();
      if (a === 'stamp') {
        r.card.balance = res.balance; r.rewards = res.rewards; r.stamped = true;
        confirmDone({ kind: 'stamp', title: res.stamps_added === 1 ? 'stamp added.' : res.stamps_added + ' stamps added.', entry: res.entry_id, n: res.stamps_added });
      } else {
        r.card.balance = res.balance; r.redeemed = true;
        r.rewards.forEach(function (x) { x.available = x.stamps_cost <= res.balance; });
        confirmDone({ kind: 'redeem', title: 'reward redeemed.', reward: res.reward_name, entry: res.entry_id });
      }
    });
  }
  /* ------------------------------------------- waiting for phone approval */
  function waitForApproval(req) {
    var r = st.result, until = new Date(req.expires_at).getTime(), completeKey = S.newKey(), done = false, lost = 0;
    st.busy = true;                                   // no scanning, scrim or Escape while a request is open
    openSheet('waiting', '<div class="sc-wait"><span class="sc-spin sc-spin-lg" aria-hidden="true"></span>' +
      '<h2 id="sc-sheet-title">waiting for ' + esc(r.customer.display_name) + '.</h2>' +
      '<p>Ask them to approve on their phone. Nothing is redeemed until they do.</p>' +
      '<p class="sc-wait-time" id="sc-wait-time" aria-live="off"></p><p class="sc-wait-net" id="sc-wait-net" role="status"></p></div>' +
      '<div class="sc-foot"><button class="sc-link" type="button" id="sc-stop">stop waiting</button></div>');
    say('Waiting for ' + r.customer.display_name + ' to approve on their phone.');
    function tickClock() {
      var left = Math.max(0, Math.round((until - Date.now()) / 1000)), el = $('sc-wait-time');
      if (el) el.textContent = left + ' s';
    }
    tickClock(); st.timer = setInterval(tickClock, 1000);
    function stop() { done = true; clearTimeout(st.poll); clearInterval(st.timer); st.busy = false; }
    $('sc-stop').addEventListener('click', function () {
      stop();
      showError('not redeemed.', 'You stopped waiting. If they approve now, nothing happens: scan again to start over, or ask them to open their code in Cupd.', true);
    });
    function poll() {
      if (done) return;
      S.approvalStatus(req.request_id).then(function (x) {
        if (done) return;
        if (!x.ok) {
          if (x.code === 'network' || x.code === 'server_error') { lost++; $('sc-wait-net').textContent = 'Connection lost. Still checking…'; return next(); }
          stop(); return showError('reward not redeemed.', S.message(x.code));
        }
        lost = 0; $('sc-wait-net').textContent = '';
        if (x.status === 'pending') return Date.now() > until + 5000 ? (stop(), expired()) : next();
        if (x.status === 'approved') return complete();
        stop();
        if (x.status === 'declined') return showError('not approved.', S.message('approval_declined'));
        return expired();
      });
    }
    function next() { st.poll = setTimeout(poll, 1500); }
    function expired() { showError('no answer.', 'The request ran out of time. Nothing was redeemed. Ask them to open their code in Cupd. and scan that.'); }
    function complete() {
      $('sc-wait-net').textContent = 'Approved. Redeeming…';
      S.completeApproval(req.request_id, completeKey).then(function (res) {
        if (done) return;
        if (!res.ok && (res.code === 'network' || res.code === 'server_error')) { $('sc-wait-net').textContent = 'Connection lost. Retrying…'; return setTimeout(complete, 1500); }   // same key: never counted twice
        stop();
        if (!res.ok) return showError('reward not redeemed.', S.message(res.code));
        walletRefresh();
        r.card.balance = res.balance; r.redeemed = true;
        r.rewards.forEach(function (x) { x.available = x.stamps_cost <= res.balance; });
        confirmDone({ kind: 'redeem', title: 'reward redeemed.', reward: res.reward_name, entry: res.entry_id });
      });
    }
    next();
  }

  /* ------------------------------- waiting for the customer to say yes */
  /* A join (customer new to this café) or a treat with the universal code.
     The server keeps the question; this only polls the answer. Join: on yes
     the answer carries a stamp session, so carry on to the stamp. Treat: on
     yes the treat is already used, so confirm it. Anything else: nothing
     was saved. */
  function waitForPrompt(q) {
    var join = q.kind === 'join', name = (q.customer && (q.customer.display_name || q.customer.username)) || 'the customer';
    var until = Date.now() + (join ? 180 : (q.seconds || 90)) * 1000, done = false;
    if (join && S.promptPush) S.promptPush(q.prompt_id);
    st.busy = true;                                   // no scanning, scrim or Escape while the question is open
    openSheet('waiting', '<div class="sc-wait"><span class="sc-spin sc-spin-lg" aria-hidden="true"></span>' +
      '<h2 id="sc-sheet-title">' + (join ? 'asked ' + esc(name) + ' to join on their phone…' : 'asked ' + esc(name) + ' on their phone…') + '</h2>' +
      '<p>' + (join ? 'They’re new here. Ask them to tap “join” in Cupd. Nothing is saved until they do.'
        : 'Ask them to tap “yes” to use ' + esc(q.reward ? q.reward.toLowerCase() : 'their treat') + ' in Cupd. Nothing is used until they do.') + '</p>' +
      '<p class="sc-wait-time" id="sc-wait-time" aria-live="off"></p><p class="sc-wait-net" id="sc-wait-net" role="status"></p></div>' +
      '<div class="sc-foot"><button class="sc-link" type="button" id="sc-stop">stop waiting</button></div>');
    say(join ? 'Asked ' + name + ' to join on their phone.' : 'Asked ' + name + ' on their phone.');
    function tickClock() {
      var left = Math.max(0, Math.round((until - Date.now()) / 1000)), el = $('sc-wait-time');
      if (el) el.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    }
    tickClock(); st.timer = setInterval(tickClock, 1000);
    function stop() { done = true; clearTimeout(st.poll); clearInterval(st.timer); st.busy = false; }
    $('sc-stop').addEventListener('click', function () {
      stop();
      showError(join ? 'not joined yet.' : 'treat not used.', 'You stopped waiting. Scan the customer again to see whether they said yes.', true);
    });
    function next() { st.poll = setTimeout(poll, POLL_MS); }
    function poll() {
      if (done) return;
      S.promptStatus(q.prompt_id).then(function (x) {
        if (done) return;
        if (!x.ok) {
          if (x.code === 'network' || x.code === 'network_error' || x.code === 'server_error') { $('sc-wait-net').textContent = 'Connection lost. Still checking…'; return next(); }
          stop(); return showError(join ? 'not joined.' : 'treat not used.', S.message(x.code));
        }
        $('sc-wait-net').textContent = '';
        if (x.status === 'pending') return Date.now() > until + 5000 ? (stop(), showError('no answer.', S.message('prompt_expired'))) : next();
        stop();
        if (x.status === 'accepted' && join && x.session) {
          buzz(30);
          st.result = x.session;
          return renderResult();
        }
        if (x.status === 'accepted' && !join) {
          var r = st.result;
          r.card.balance = typeof x.balance === 'number' ? x.balance : r.card.balance; r.redeemed = true;
          r.rewards.forEach(function (w) { w.available = w.stamps_cost <= r.card.balance; });
          walletRefresh();
          return confirmDone({ kind: 'redeem', title: 'treat used.', reward: x.reward_name || q.reward || '', entry: x.entry_id });
        }
        if (x.status === 'declined') return showError(join ? 'didn’t join.' : 'said no.', S.message(join ? 'join_declined' : 'treat_declined'), true);
        if (x.status === 'failed') return showError(join ? 'not joined.' : 'treat not used.', S.message(x.fail_code || 'server_error'));
        if (x.status === 'cancelled' && x.fail_code !== 'expired') return showError(join ? 'not joined.' : 'treat not used.', S.message('prompt_cancelled'), true);
        return showError('no answer.', S.message('prompt_expired'), true);
      });
    }
    next();
  }

  function flash(msg) {
    var p = sheet.querySelector('.sc-flash');
    if (!p) { p = document.createElement('p'); p.className = 'sc-flash'; p.setAttribute('role', 'alert'); sheet.insertBefore(p, sheet.querySelector('.sc-foot')); }
    p.textContent = msg + ' Tap again to retry: it won’t be counted twice.';
  }

  /* --------------------------------------------------------- confirmation */
  function confirmDone(c) {
    var r = st.result;
    closeSheet(false);
    buzz([20, 40, 60]);
    var nr = nextReward(r);
    var canRedeemNow = c.kind === 'stamp' && (r.can_redeem || r.redeem_via === 'customer_approval') && !r.redeemed && r.rewards.some(function (x) { return x.available; });
    var h = '<div class="sc-confirm-mark" aria-hidden="true">✓</div>' +
      '<h2 id="sc-confirm-title">' + esc(c.title) + '</h2>' +
      (c.kind === 'redeem' ? '<p class="sc-confirm-reward">' + esc(c.reward) + '</p>' : '') +
      '<p class="sc-confirm-who">' + esc(r.customer.display_name) + ' · <strong>' + r.card.balance + ' of ' + r.card.stamps_required + '</strong></p>' +
      '<p class="sc-confirm-next">' + esc(nr.text) + '</p>' +
      '<div class="sc-confirm-actions">' +
      (canRedeemNow ? '<button class="sc-btn sc-btn-xl sc-btn-light" type="button" data-c="redeem">' + (r.can_redeem ? 'redeem now' : 'ask to use a treat') + '</button>' : '') +
      '<button class="sc-btn sc-btn-xl ' + (canRedeemNow ? 'sc-btn-outline' : 'sc-btn-light') + '" type="button" data-c="next">scan next' + (canRedeemNow ? '' : '<i class="sc-auto" aria-hidden="true"></i>') + '</button>' +
      '<button class="sc-link sc-link-light" type="button" data-c="undo">undo</button></div>' +
      '<p class="sc-confirm-loc">' + esc(st.location.name) + ' · ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</p>';
    confirmEl.innerHTML = h;
    confirmEl.hidden = false;
    setState('confirm');
    confirmEl.focus();
    say(c.title + ' ' + r.customer.display_name + ', ' + r.card.balance + ' of ' + r.card.stamps_required + '.');
    confirmEl.querySelector('[data-c="next"]').addEventListener('click', resume);
    confirmEl.querySelector('[data-c="undo"]').addEventListener('click', function () { undo(c); });
    var rd = confirmEl.querySelector('[data-c="redeem"]');
    if (rd) rd.addEventListener('click', function () { hideConfirm(); renderResult(); });
    clearTimeout(st.autoTimer);
    if (!canRedeemNow) {
      confirmEl.classList.add('auto');
      st.autoTimer = setTimeout(function () { if (!confirmEl.hidden) resume(); }, AUTO_NEXT_MS);
      confirmEl.addEventListener('pointerdown', stopAuto, { once: true });
    }
  }
  function stopAuto() { clearTimeout(st.autoTimer); confirmEl.classList.remove('auto'); }
  function hideConfirm() { clearTimeout(st.autoTimer); confirmEl.hidden = true; confirmEl.classList.remove('auto'); }

  function undo(c) {
    stopAuto();
    var key = S.newKey();
    confirmEl.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    S.reverse(c.entry, c.kind === 'stamp' ? 'Undone at the counter.' : 'Redemption undone at the counter.', key).then(function (r) {
      if (!r.ok) {
        confirmEl.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
        var p = confirmEl.querySelector('.sc-confirm-next'); p.textContent = S.message(r.code); return;
      }
      st.result.card.balance = r.balance;
      walletRefresh();
      hideConfirm();
      showError('undone.', (c.kind === 'stamp' ? 'The stamp was removed. ' : 'The reward was put back. ') + st.result.customer.display_name + ' has ' + r.balance + ' of ' + st.result.card.stamps_required + '.', true);
    });
  }

  /* ----------------------------------------------------------- sheets */
  function openSheet(kind, html) {
    sheet.setAttribute('data-kind', kind);
    sheet.innerHTML = html;
    sheet.hidden = false; scrim.hidden = false;
    setState('sheet');
    sheet.focus();
  }
  function closeSheet(andResume) {
    clearInterval(st.timer);
    sheet.hidden = true; scrim.hidden = true; sheet.innerHTML = '';
    if (andResume) resume();
  }
  function showError(title, text, neutral) {
    st.busy = false;
    openSheet('error', '<div class="sc-error' + (neutral ? ' neutral' : '') + '"><h2 id="sc-sheet-title">' + esc(title) + '</h2><p>' + esc(text) + '</p></div>' +
      '<button class="sc-btn sc-btn-xl" type="button" id="sc-again">scan next</button>');
    $('sc-again').addEventListener('click', resume);
    $('sc-again').focus();
    buzz(neutral ? 20 : [80, 60, 80]);
    say(title + ' ' + text);
  }

  function manualEntry() {
    st.scanning = false;
    openSheet('manual', '<h2 id="sc-sheet-title">type a code.</h2>' +
      '<p class="sc-sub" id="sc-code-help">Ask the customer for the 8-digit code under the QR in their Cupd. app.</p>' +
      '<label class="sc-label" for="sc-code">customer code</label>' +
      '<input class="sc-input" id="sc-code" inputmode="numeric" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" placeholder="1234 5678" aria-describedby="sc-code-help sc-code-err">' +
      '<p class="sc-field-err" id="sc-code-err" hidden></p>' +
      '<button class="sc-btn sc-btn-xl" type="button" id="sc-find">find customer</button>' +
      '<button class="sc-link" type="button" id="sc-code-kind" aria-pressed="false">it’s a 20-character code</button>' +
      '<div class="sc-foot"><button class="sc-link" type="button" id="sc-back">back to camera</button></div>');
    var input = $('sc-code'), long = false;
    $('sc-code-kind').addEventListener('click', function () {
      long = !long;
      this.setAttribute('aria-pressed', String(long));
      this.textContent = long ? 'it’s an 8-digit code' : 'it’s a 20-character code';
      input.setAttribute('inputmode', long ? 'text' : 'numeric');
      input.setAttribute('autocapitalize', long ? 'characters' : 'off');
      input.setAttribute('placeholder', long ? 'XXXXX-XXXXX-XXXXX-XXXXX' : '1234 5678');
      $('sc-code-help').textContent = long ? 'Type the 20 characters under the customer’s Cupd. code or Wallet pass. Dashes and spaces don’t matter.' : 'Ask the customer for the 8-digit code under the QR in their Cupd. app.';
      input.value = ''; $('sc-code-err').hidden = true; input.focus();
    });
    input.addEventListener('input', function () {
      var d = input.value.replace(/\D/g, '');
      if (!long && /^\d+$/.test(input.value.replace(/\s/g, '')) && d.length <= 8) input.value = d.length > 4 ? d.slice(0, 4) + ' ' + d.slice(4) : d;
      $('sc-code-err').hidden = true;
    });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    function submit() {
      var v = input.value.trim();
      var digits = v.replace(/\s/g, '');
      if (!v) { $('sc-code-err').textContent = 'Enter the customer’s code.'; $('sc-code-err').hidden = false; input.focus(); return; }
      if (/^\d+$/.test(digits) && digits.length !== 8 && digits.length !== 20) { $('sc-code-err').textContent = 'The code has 8 digits.'; $('sc-code-err').hidden = false; input.focus(); return; }
      var u = /^\d{8}$/.test(digits) ? null : universalCode(v);
      if (!u && (long || digits.length > 8)) { $('sc-code-err').textContent = 'The code has 20 letters and numbers. Check it and try again.'; $('sc-code-err').hidden = false; input.focus(); return; }
      closeSheet(false);
      lookUp(u || v);
    }
    $('sc-find').addEventListener('click', submit);
    $('sc-back').addEventListener('click', resume);
    setTimeout(function () { input.focus(); }, 50);
  }

  function pickLocation(required) {
    st.scanning = false;
    var h = '<h2 id="sc-sheet-title">where are you working?</h2><p class="sc-sub">Stamps go on this café’s card. You can change it any time.</p><div class="sc-locs">';
    var NOTE = { honour: 'Treats ended · rewards only', paused: 'Treats ended', none: 'Treats not on', past_due: '' , active: '' };
    st.locations.forEach(function (l) {
      var cur = !!(st.location && st.location.id === l.id);
      var note = NOTE[l.treats] || (cur ? 'current' : '');
      h += '<button type="button" class="sc-loc-opt" data-id="' + esc(l.id) + '" aria-pressed="' + cur + '"' + (l.entitled ? '' : ' data-off="1"') + '>' +
        '<span>' + esc(l.name) + '</span><small>' + esc(note || (cur ? 'current' : '')) + '</small></button>';
    });
    h += '</div>' + (required ? '' : '<div class="sc-foot"><button class="sc-link" type="button" id="sc-back">back to camera</button></div>');
    openSheet('location', h);
    sheet.querySelectorAll('.sc-loc-opt').forEach(function (b) {
      b.addEventListener('click', function () {
        st.location = st.locations.filter(function (l) { return l.id === b.getAttribute('data-id'); })[0];
        localStorage.setItem(LOC_KEY, st.location.id);
        renderLocation();
        say('Scanning for ' + st.location.name + '.');
        closeSheet(false);
        if (st.stream) resume(); else startCamera(false);
      });
    });
    if ($('sc-back')) $('sc-back').addEventListener('click', resume);
  }

  function menu() {
    st.scanning = false;
    var dash = st.locations.some(function (l) { return l.dashboard; });
    var h = '<h2 id="sc-sheet-title">' + esc(st.me ? st.me.user.name : '') + '</h2><p class="sc-sub">' + esc(st.me ? st.me.user.email : '') + '</p><div class="sc-menu">';
    if (dash) h += '<a class="sc-menu-item" href="/business/app/">dashboard</a>';
    h += '<a class="sc-menu-item" href="/business/app/transactions/">today’s stamps</a>';
    if (S.mode === 'fixtures') h += '<a class="sc-menu-item" href="/business/scan/dev-codes/">development codes</a>';
    h += '<button class="sc-menu-item" type="button" id="sc-signout">sign out</button></div>' +
      '<div class="sc-foot"><button class="sc-link" type="button" id="sc-back">back to camera</button></div>';
    openSheet('menu', h);
    $('sc-signout').addEventListener('click', signOut);
    $('sc-back').addEventListener('click', resume);
  }
  function signOut() {
    stopCamera();
    var b = document.getElementById('sc-signout'); if (b) { b.disabled = true; b.textContent = 'signing out…'; }
    S.signOutAndLeave();
  }

  if (S.mode === 'fixtures') document.documentElement.classList.add('is-dev');
  boot();

  // for tests and the development codes page
  window.CupdBizScanner = { lookUp: function (c) { lookUp(c); }, state: function () { return root.getAttribute('data-state'); } };
})();
