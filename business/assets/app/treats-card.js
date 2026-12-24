/* ==========================================================================
   Cupd. Treats card: the customer's card, drawn to card-design-spec v2
   (~/cupd-treats-pilot/docs/treats/card-design-spec.md), the same spec the
   app follows in treats-card.tsx, so the dashboard preview matches it.

   CupdTreatsCard.render(opts) returns a DOM element. Built with DOM calls
   and the CSSOM only (the CSP allows no inline style attributes).
     opts.design         resolved design from the server, or a draft
     opts.cafeName, opts.programmeName, opts.logoUrl
     opts.stampsRequired, opts.balance, opts.rewards [{name, stamps_cost}]
     opts.width          card width in px (stamp area = width − 48)
   CupdTreatsCard.resolve(draft) mirrors treats_card_design_resolved() in
   t-11, for previewing unsaved edits; saved cards use the server's values.
   CupdTreatsCard.check(draft) mirrors loyalty_save_card_design's refusals.
   ========================================================================== */
(function () {
  'use strict';
  var INK = '#111111', CREAM = '#F5F1E8';
  var ICONS = ['cup', 'takeaway', 'bean', 'heart', 'star', 'leaf', 'cookie', 'cupcake', 'flower'];
  var FONT = '"Courier New", Courier, monospace';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var HEX = /^#[0-9A-F]{6}$/;

  /* WCAG 2 relative luminance and contrast, exactly as t-11. */
  function lum(hex) {
    var c = [0, 1, 2].map(function (i) {
      var v = parseInt(hex.substr(1 + i * 2, 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function onColour(bg) { return contrast(bg, INK) >= contrast(bg, CREAM) ? INK : CREAM; }
  function up(h) { return String(h == null ? '' : h).trim().toUpperCase(); }

  function resolve(d) {
    d = d || {};
    var card = up(d.card_colour || CREAM), accent = up(d.accent_colour || INK), icon = d.stamp_icon || 'cup';
    if (!HEX.test(card) || Math.max(contrast(card, INK), contrast(card, CREAM)) < 4.5) card = CREAM;
    if (!HEX.test(accent) || contrast(card, accent) < 3) accent = onColour(card);
    if (ICONS.indexOf(icon) < 0) icon = 'cup';
    var rt = String(d.reward_text == null ? '' : d.reward_text).trim();
    return { version: 1, stamp_icon: icon, card_colour: card, accent_colour: accent, text_colour: onColour(card),
      reward_text: rt || null, show_logo: d.show_logo !== false };
  }
  /* The server's refusals, for live feedback. The server still decides. */
  function check(d) {
    var card = up(d.card_colour), accent = up(d.accent_colour), rt = String(d.reward_text == null ? '' : d.reward_text).trim();
    if (!HEX.test(card)) return { ok: false, code: 'invalid_design', field: 'card_colour' };
    if (!HEX.test(accent)) return { ok: false, code: 'invalid_design', field: 'accent_colour' };
    var t = Math.max(contrast(card, INK), contrast(card, CREAM));
    if (t < 4.5) return { ok: false, code: 'low_contrast', field: 'card_colour', contrast: Math.round(t * 100) / 100, minimum: 4.5 };
    var a = contrast(card, accent);
    if (a < 3) return { ok: false, code: 'low_contrast', field: 'accent_colour', contrast: Math.round(a * 100) / 100, minimum: 3 };
    if (ICONS.indexOf(d.stamp_icon) < 0) return { ok: false, code: 'invalid_design', field: 'stamp_icon' };
    if (rt.length > 60) return { ok: false, code: 'invalid_design', field: 'reward_text' };
    return { ok: true };
  }

  /* Faded text stays readable (spec v2.1): the spec's opacity, raised in
     0.01 steps until the blend reaches 4.5:1 on the card, drawn as the
     OPAQUE blended colour (8-bit alpha would round it lighter). Full
     opacity always passes, since the card's text is itself ≥4.5:1.
     These elements also set opacity 1 inline, so a page's own .tc-* CSS
     can't stack a second fade on top. */
  function blendHex(fg, bg, a) {
    return '#' + [0, 1, 2].map(function (i) {
      var f = parseInt(fg.substr(1 + i * 2, 2), 16), b = parseInt(bg.substr(1 + i * 2, 2), 16);
      var v = Math.round(f * a + b * (1 - a)).toString(16); return v.length < 2 ? '0' + v : v;
    }).join('').toUpperCase();
  }
  function readableAlpha(text, card, a) {
    for (var k = Math.round(a * 100); k < 100; k++) if (contrast(blendHex(text, card, k / 100), card) >= 4.5) return k / 100;
    return 1;
  }
  function rgba(hex, a) { return 'rgba(' + [0, 1, 2].map(function (i) { return parseInt(hex.substr(1 + i * 2, 2), 16); }).join(',') + ',' + a + ')'; }
  function el(tag, css, text) {
    var e = document.createElement(tag);
    if (css) Object.keys(css).forEach(function (k) { e.style[k] = css[k]; });
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs) { var e = document.createElementNS(SVGNS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function plural(n, one, many) { return n === 1 ? one : many; }

  /* Layout, exactly as src/lib/card-design.ts (spec v2). */
  var MAX_COLUMNS = 6, STAMP_MIN = 24, STAMP_MAX = 40, STAMP_GAP = 12, PAD = 24, FRAME_INSET = 7;
  function stampRows(n, innerWidth) {
    var s = Math.max(1, Math.floor(n) || 1);
    var fit = innerWidth > 0 ? Math.floor((innerWidth + STAMP_GAP) / (STAMP_MIN + STAMP_GAP)) : MAX_COLUMNS;
    var maxCols = Math.max(2, Math.min(MAX_COLUMNS, fit)), r, i, out = [];
    if (s <= Math.min(5, maxCols)) return [s];
    var best = null;
    for (r = 2; r * r <= s; r++) {
      if (s % r !== 0) continue;
      var c = s / r; if (c > maxCols) continue;
      var score = Math.abs(c / r - 2);
      if (!best || score < best.score) best = { c: c, r: r, score: score };
    }
    if (best) { for (i = 0; i < best.r; i++) out.push(best.c); return out; }
    var rows = Math.ceil(s / maxCols), base = Math.floor(s / rows), extra = s % rows;
    for (i = 0; i < rows; i++) out.push(base + (i < extra ? 1 : 0));
    return out;
  }
  function stampDiameter(innerWidth, rows) {
    var cols = Math.max.apply(null, [1].concat(rows));
    return Math.max(STAMP_MIN, Math.min(STAMP_MAX, Math.floor((innerWidth - (cols - 1) * STAMP_GAP) / cols)));
  }
  var TILT = [-6, 3, -2, 5, -4, 2, 0];
  function stampTilt(i) { var k = TILT.length; return TILT[((Math.floor(i) % k) + k) % k]; }

  function icon(key, size, fill, box) {   // a 24-unit MDI glyph, centred in a box-sized square
    var g = svg('g', { transform: 'translate(' + (box - size) / 2 + ',' + (box - size) / 2 + ') scale(' + size / 24 + ')' });
    g.appendChild(svg('path', { d: window.CupdCardIcons.paths[key] || '', fill: fill }));
    return g;
  }
  function stamp(i, D, d, filled, rewardSlot) {
    var s = svg('svg', { width: D, height: D, viewBox: '0 0 ' + D + ' ' + D, 'aria-hidden': 'true', focusable: 'false' });
    s.style.display = 'block'; s.style.overflow = 'visible';
    var text = d.text_colour, accent = d.accent_colour, c = D / 2;
    if (filled) {
      var on = onColour(accent), ring = Math.max(2, Math.round(D * 0.08));
      s.appendChild(svg('circle', { cx: c, cy: c, r: c, fill: accent }));
      s.appendChild(svg('circle', { cx: c, cy: c, r: c - ring - 0.5, fill: 'none', stroke: rgba(on, 0.4), 'stroke-width': 1 }));
      s.appendChild(icon(rewardSlot ? 'gift' : d.stamp_icon, Math.round(D * 0.5), on, D));
      s.style.transform = 'rotate(' + stampTilt(i) + 'deg)';
    } else if (rewardSlot) {
      s.appendChild(svg('circle', { cx: c, cy: c, r: c - 0.625, fill: 'none', stroke: rgba(accent, 0.6), 'stroke-width': 1.25, 'stroke-dasharray': '4 4' }));
      s.appendChild(icon('gift', Math.round(D * 0.46), rgba(accent, 0.7), D));
    } else {
      s.appendChild(svg('circle', { cx: c, cy: c, r: c - 0.625, fill: 'none', stroke: rgba(text, 0.3), 'stroke-width': 1.25, 'stroke-dasharray': '4 4' }));
      var t = svg('text', { x: c, y: c, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: blendHex(text, d.card_colour, readableAlpha(text, d.card_colour, 0.4)), 'font-size': Math.max(9, Math.round(D * 0.3)), 'font-family': FONT });
      t.textContent = String(i + 1); s.appendChild(t);
    }
    s.setAttribute('class', 'tc-stamp' + (filled ? ' is-on' : '') + (rewardSlot ? ' is-reward' : ''));
    return s;
  }

  function render(o) {
    var d = o.design && o.design.text_colour ? o.design : resolve(o.design);
    var text = d.text_colour, accent = d.accent_colour, onAccent = onColour(accent);
    var faint = rgba(text, 0.18), muted = blendHex(text, d.card_colour, readableAlpha(text, d.card_colour, 0.55));
    var n = Math.max(1, o.stampsRequired | 0), bal = Math.max(0, o.balance | 0), filledN = Math.min(bal, n), saved = Math.max(0, bal - n);
    var rewards = (o.rewards || []).filter(function (r) { return r && r.name; }).slice().sort(function (a, b) { return a.stamps_cost - b.stamps_cost; });
    // available comes from the server on real cards; in the preview, a treat is ready when the balance covers it
    var ready = rewards.filter(function (r) { return typeof r.available === 'boolean' ? r.available : r.stamps_cost <= bal; });
    var isReady = ready.length > 0;
    var width = o.width || 320, inner = width - 2 * PAD;

    var card = el('div', { opacity: '1', position: 'relative', background: d.card_colour, color: text, borderRadius: '16px', border: '1px solid ' + rgba(text, 0.12),
      padding: (PAD + 2) + 'px ' + PAD + 'px ' + (PAD - 6) + 'px', width: width + 'px', boxSizing: 'border-box', fontFamily: FONT, overflow: 'hidden' });
    card.className = 'tc-card' + (isReady ? ' is-ready' : '');
    var frame = el('div', { position: 'absolute', top: FRAME_INSET + 'px', left: FRAME_INSET + 'px', right: FRAME_INSET + 'px', bottom: FRAME_INSET + 'px',
      borderRadius: '11px', border: isReady ? '1.5px solid ' + accent : '1px solid ' + faint, pointerEvents: 'none' });
    frame.className = 'tc-frame';
    card.appendChild(frame);

    if (isReady) {   // "✦ treat ready. ✦"
      var wrap = el('div', { display: 'flex', justifyContent: 'center', marginBottom: '14px' });
      var seal = el('div', { display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '5px 12px', borderRadius: '999px', background: accent, color: onAccent });
      seal.className = 'tc-seal';
      var star = function () { var x = svg('svg', { width: 11, height: 11, viewBox: '0 0 11 11', 'aria-hidden': 'true', focusable: 'false' }); x.style.display = 'block'; x.appendChild(icon('seal', 11, onAccent, 11)); return x; };
      seal.appendChild(star());
      seal.appendChild(el('span', { fontWeight: '700', fontSize: '12px', letterSpacing: '0.5px', lineHeight: '15px' }, 'treat ready.'));
      seal.appendChild(star());
      wrap.appendChild(seal); card.appendChild(wrap);
    }

    var head = el('div', { position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' });
    if (d.show_logo && o.logoUrl) {
      var lg = el('span', { width: '44px', height: '44px', borderRadius: '50%', overflow: 'hidden', border: '1px solid ' + rgba(text, 0.12), boxSizing: 'border-box', display: 'block', marginBottom: '10px' });
      var im = document.createElement('img'); im.src = o.logoUrl; im.alt = ''; im.width = 44; im.height = 44;
      im.style.width = '100%'; im.style.height = '100%'; im.style.objectFit = 'cover'; im.style.display = 'block';
      lg.appendChild(im); head.appendChild(lg);
    }
    var kicker = (String(o.programmeName || '').trim() || 'loyalty card').toUpperCase();
    head.appendChild(el('div', { fontSize: '10px', letterSpacing: '2px', lineHeight: '13px', color: blendHex(text, d.card_colour, readableAlpha(text, d.card_colour, 0.6)), opacity: '1' }, kicker)).className = 'tc-kicker';
    head.appendChild(el('div', { fontWeight: '700', fontSize: '20px', lineHeight: '25px', marginTop: '4px', color: text, overflowWrap: 'anywhere' }, o.cafeName || '')).className = 'tc-name';
    card.appendChild(head);

    var orn = el('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', margin: '14px 0 18px' });
    orn.appendChild(el('span', { width: '36px', height: '1px', background: faint, display: 'block' }));
    orn.appendChild(el('span', { width: '5px', height: '5px', background: accent, transform: 'rotate(45deg)', display: 'block' }));
    orn.appendChild(el('span', { width: '36px', height: '1px', background: faint, display: 'block' }));
    orn.className = 'tc-ornament';
    card.appendChild(orn);

    var rows = stampRows(n, inner), D = stampDiameter(inner, rows), at = 0;
    var grid = el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: STAMP_GAP + 'px', minHeight: '24px' });
    grid.className = 'tc-grid';
    rows.forEach(function (count) {
      var row = el('div', { display: 'flex', justifyContent: 'center', gap: STAMP_GAP + 'px' });
      row.className = 'tc-row';
      for (var k = 0; k < count; k++, at++) row.appendChild(stamp(at, D, d, at < filledN, at === n - 1));
      grid.appendChild(row);
    });
    card.appendChild(grid);

    /* as cardRewardLine() in the app: ready > café's wording > countdown */
    var line;
    if (ready.length === 1) line = ready[0].name + ' ready.';
    else if (ready.length > 1) line = ready.length + ' treats ready.';
    else if (d.reward_text) line = d.reward_text;
    else if (rewards.length) { var left = Math.max(0, rewards[0].stamps_cost - bal); line = left + ' more ' + plural(left, 'stamp', 'stamps') + ' for ' + rewards[0].name + '.'; }
    else line = '';
    if (line) card.appendChild(el('div', { fontSize: '13px', lineHeight: '19px', marginTop: '18px', textAlign: 'center', color: text, fontWeight: isReady ? '700' : '400' }, line)).className = 'tc-line';

    var foot = el('div', { marginTop: '16px', paddingTop: '10px', borderTop: '1px solid ' + faint, display: 'flex', justifyContent: 'space-between', fontSize: '10px', letterSpacing: '1px', color: muted, opacity: '1' });
    foot.className = 'tc-foot';
    foot.appendChild(el('span', null, filledN + ' of ' + n + (saved > 0 ? ' · +' + saved + ' saved' : '')));   // #ref is app-only
    card.appendChild(foot);

    var said = (o.cafeName || 'Café') + ' card, ' + filledN + ' of ' + n + ' stamps.' + (line ? ' ' + line : '');   // cardAccessibilityLabel()
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', said);
    return card;
  }

  window.CupdTreatsCard = { render: render, readableAlpha: readableAlpha, stampRows: stampRows, stampDiameter: stampDiameter, stampTilt: stampTilt, resolve: resolve, check: check, contrast: contrast, onColour: onColour, ICONS: ICONS, INK: INK, CREAM: CREAM };
})();
