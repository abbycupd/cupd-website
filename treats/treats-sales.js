/* Cupd. Treats sales page: the interactive card, the Start Treats switch and
   a fallback when the waiting list can't open.
   The card is drawn by business/assets/app/treats-card.js, the renderer the
   dashboard preview uses, to the card spec the Cupd. app follows. Nothing
   here is saved or sent: no network calls, cookies or storage. The café and
   its card are fictional. */
(function () {
  'use strict';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ---- Start Treats: prepared, off until checkout is approved ---------- */
  var cfg = window.CUPD_TREATS_SALES || {};
  if (cfg.checkoutOpen) {
    $$('[data-start-treats]').forEach(function (a) {
      a.href = cfg.startUrl || '/business/app/billing/';
      a.innerHTML = 'Start Treats <span class="arrow" aria-hidden="true">→</span>';
    });
    $$('[data-pilot-only]').forEach(function (x) { x.hidden = true; });
    $$('[data-open-only]').forEach(function (x) { x.hidden = false; });
  }

  /* ---- Waiting list fallback: if the form can't open, offer email ------ */
  var tw = document.getElementById('for-cafes'), fb = $('[data-waitlist-fallback]');
  if (tw && fb && !cfg.checkoutOpen) {
    setTimeout(function () {
      if (!tw.hidden) return;
      fb.hidden = false;
      fb.id = fb.id || 'for-cafes-email';
      $$('[data-start-treats]').forEach(function (a) { if (a.getAttribute('href') === '#for-cafes') a.setAttribute('href', '#' + fb.id); });
    }, 2500);
  }

  /* ---- The interactive card ------------------------------------------ */
  var box = $('[data-ts-demo]'), TC = window.CupdTreatsCard, IC = window.CupdCardIcons;
  if (!box || !TC || !IC) return;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var LABEL = { cup: 'Cup', takeaway: 'Takeaway cup', bean: 'Bean', heart: 'Heart', star: 'Star', leaf: 'Leaf', cookie: 'Cookie', cupcake: 'Cupcake', flower: 'Flower' };
  /* Card and stamp colour pairs. Each passes the server's rules (text 4.5:1, stamps 3:1). */
  var LOOKS = [
    ['#F5F1E8', '#263A4C', 'Cream and navy'], ['#263A4C', '#F5F1E8', 'Navy and cream'], ['#E9D8C4', '#7A2E2E', 'Latte and oxblood'],
    ['#DCE5DD', '#2F4A3A', 'Sage and forest'], ['#2F4A3A', '#E9D8C4', 'Forest and latte'], ['#FFFFFF', '#B5532F', 'White and terracotta'],
  ].filter(function (x) { return TC.check({ card_colour: x[0], accent_colour: x[1], stamp_icon: 'cup' }).ok; });
  var REQ = 8, REWARD = { name: 'Any drink', stamps_cost: REQ };
  var st = { n: 5, icon: 'cup', look: 0, fresh: false };

  var cardEl = $('[data-ts-card]', box), status = $('[data-ts-status]', box);
  var stampBtn = $('[data-ts-stamp]', box), redeemBtn = $('[data-ts-redeem]', box);

  function draw() {
    var w = Math.max(260, Math.min(360, cardEl.clientWidth || 340));
    var look = LOOKS[st.look] || LOOKS[0];
    var card = TC.render({
      design: TC.resolve({ stamp_icon: st.icon, card_colour: look[0], accent_colour: look[1], show_logo: false }),
      cafeName: 'Cupd Café', programmeName: 'Cupd Café regulars', stampsRequired: REQ, balance: st.n, rewards: [REWARD], width: w,
    });
    if (st.fresh && !reduce) { var on = card.querySelectorAll('.tc-stamp.is-on'); if (on.length) on[on.length - 1].classList.add('tc-new'); }
    st.fresh = false;
    cardEl.textContent = '';
    cardEl.appendChild(card);
    var full = st.n >= REQ;
    stampBtn.disabled = full;
    redeemBtn.disabled = !full;
    redeemBtn.className = 'btn' + (full ? '' : ' btn-ghost');
  }
  function say(t) { status.textContent = t; }

  stampBtn.addEventListener('click', function () {
    if (st.n >= REQ) return;
    st.n += 1; st.fresh = true; draw();
    say(st.n >= REQ ? 'Stamp added. 8 of 8: the treat is ready. Tap “Redeem treat”.' : 'Stamp added. ' + st.n + ' of 8 stamps, ' + (REQ - st.n) + ' to go.');
    (st.n >= REQ ? redeemBtn : stampBtn).focus();
  });
  redeemBtn.addEventListener('click', function () {
    if (st.n < REQ) return;
    st.n = 0; draw();
    say('Treat redeemed. Enjoy. The card starts again at 0 of 8.');
    stampBtn.focus();
  });

  /* Design controls: real radio buttons, so arrow keys and screen readers just work. */
  var icons = $('[data-ts-icons]', box), colours = $('[data-ts-colours]', box);
  icons.innerHTML = TC.ICONS.filter(function (k) { return IC.paths[k]; }).map(function (k) {
    return '<label class="ts-opt" title="' + LABEL[k] + '"><input type="radio" name="ts-icon" value="' + k + '"' + (k === st.icon ? ' checked' : '') + '>' +
      '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false"><path d="' + IC.paths[k] + '"></path></svg><span class="visually-hidden">' + LABEL[k] + '</span></label>';
  }).join('');
  colours.innerHTML = LOOKS.map(function (x, i) {
    return '<label class="ts-opt ts-sw" title="' + x[2] + '"><input type="radio" name="ts-look" value="' + i + '"' + (i === st.look ? ' checked' : '') + '>' +
      '<span class="ts-sw-c" data-c1="' + x[0] + '" data-c2="' + x[1] + '" aria-hidden="true"></span><span class="visually-hidden">' + x[2] + '</span></label>';
  }).join('');
  /* Swatch colours through the CSSOM (the page's CSP allows no inline styles). */
  $$('[data-c1]', colours).forEach(function (s) { s.style.background = s.getAttribute('data-c1'); s.style.boxShadow = 'inset 0 0 0 7px ' + s.getAttribute('data-c1') + ', inset 0 0 0 20px ' + s.getAttribute('data-c2'); });
  icons.addEventListener('change', function (e) { st.icon = e.target.value; draw(); say('Stamp: ' + LABEL[st.icon].toLowerCase() + '.'); });
  colours.addEventListener('change', function (e) { st.look = +e.target.value; draw(); say('Colours: ' + LOOKS[st.look][2].toLowerCase() + '.'); });

  draw();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(draw, 150); });
})();
