/* ==========================================================================
   Cupd. café previews
   --------------------------------------------------------------------------
   One renderer for how a café looks inside the Cupd. app, used by the For
   cafés pages, the public demo and the management dashboard, so every
   preview matches. Returns HTML strings; no inline styles (CSP-safe), sizes
   and colours are applied afterwards with CupdPreview.paint(root).

   The café page layout follows the app's existing café screen (name,
   claimed mark, address, rating and cupd counts, recent cupds) and adds the
   proposed owner sections: cover photo, story, opening hours, menu, photos
   and links. Those sections need the app changes listed in
   docs/cafes/APP-INTEGRATION.md before they appear in the real app.
   ========================================================================== */
(function () {
  'use strict';

  var DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  var DAY_NAMES = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  var TAGS = { v: 'vegetarian', vg: 'vegan', gf: 'gluten free' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(p) { return p == null ? '' : '£' + (p / 100).toFixed(2); }
  function safeUrl(u) {
    u = String(u || '');
    return /^(\/cafes\/assets\/photos\/[a-z-]+\.svg|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|blob:[^"'<>\s]+)$/.test(u) ? u : '';
  }
  function img(u, alt, cls) {
    var s = safeUrl(u);
    return s ? '<img class="' + (cls || '') + '" src="' + esc(s) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async">' : '';
  }
  function dayKey(d) { return DAYS[(d.getDay() + 6) % 7]; }
  function hhmm(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function nice(t) {
    var h = +t.slice(0, 2), m = t.slice(3);
    var ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
    return h + (m === '00' ? '' : ':' + m) + ap;
  }
  function ranges(r) { return r && r.length ? r.map(function (x) { return nice(x[0]) + '–' + nice(x[1]); }).join(', ') : 'Closed'; }

  /* "Open now · until 5pm" / "Closed · opens 8:30am tomorrow" */
  function openState(hours, now) {
    now = now || new Date();
    var k = dayKey(now), t = hhmm(now), today = (hours && hours[k]) || [];
    for (var i = 0; i < today.length; i++) if (t >= today[i][0] && t < today[i][1]) return { open: true, text: 'Open now · until ' + nice(today[i][1]) };
    for (var j = 0; j < today.length; j++) if (t < today[j][0]) return { open: false, text: 'Closed · opens ' + nice(today[j][0]) };
    for (var d = 1; d <= 7; d++) {
      var nk = DAYS[(DAYS.indexOf(k) + d) % 7], r = (hours && hours[nk]) || [];
      if (r.length) return { open: false, text: 'Closed · opens ' + nice(r[0][0]) + ' ' + (d === 1 ? 'tomorrow' : DAY_NAMES[nk]) };
    }
    return null;
  }

  function hasHours(h) { return !!h && DAYS.some(function (k) { return h[k] && h[k].length; }); }

  /* The café screen, as a phone. */
  function cafe(p, o) {
    o = o || {};
    var now = o.now || new Date();
    var stats = p.stats || {};
    var st = hasHours(p.hours) ? openState(p.hours, now) : null;
    var menu = (p.menu || []).filter(function (s) { return s.items && s.items.length; });
    var links = p.links || {};
    var linkRows = [];
    if (links.website) linkRows.push(['Website', links.website.replace(/^https:\/\//, '').replace(/\/$/, '')]);
    if (links.instagram) linkRows.push(['Instagram', '@' + links.instagram]);
    if (links.tiktok) linkRows.push(['TikTok', '@' + links.tiktok]);
    if (links.phone) linkRows.push(['Call', links.phone]);
    if (links.email) linkRows.push(['Email', links.email]);
    var story = String(p.story || '');
    var long = story.length > 220;

    var h = '<div class="cp-phone' + (o.size ? ' cp-' + o.size : '') + '"' + (o.label ? ' role="img" aria-label="' + esc(o.label) + '"' : '') + '><div class="cp-screen"' + (o.label ? ' aria-hidden="true"' : '') + '>' +
      '<div class="cp-status"><span>9:41</span><span class="cp-status-r">▮▮▮ ◔</span></div>' +
      '<div class="cp-bar"><span>‹ back</span><span class="cp-want">☆ want to try</span></div>' +
      '<div class="cp-scroll">' +
      (p.cover ? '<div class="cp-cover">' + img(p.cover, 'Cover photo of ' + (p.name || 'the café')) + '</div>' : '') +
      '<div class="cp-head"><h3 class="cp-name">' + esc(p.name || 'Your café') + (p.claimed !== false ? ' <span class="cp-tick" title="claimed café">✓</span>' : '') + '</h3>' +
        (p.address ? '<p class="cp-addr">' + esc(p.address) + '</p>' : '') +
        (p.claimed !== false ? '<p class="cp-claimed">claimed café</p>' : '') + '</div>' +
      (p.tagline ? '<p class="cp-tagline">' + esc(p.tagline) + '</p>' : '') +
      '<dl class="cp-stats"><div><dt>avg rating</dt><dd>' + esc(stats.rating != null ? Number(stats.rating).toFixed(1) : '—') + '</dd></div>' +
        '<div><dt>cupds</dt><dd>' + esc(stats.cupds != null ? stats.cupds : '—') + '</dd></div>' +
        '<div><dt>people</dt><dd>' + esc(stats.people != null ? stats.people : '—') + '</dd></div></dl>' +
      (o.treats ? '<div class="cp-treats"><span>Cupd. Treats</span><b>' + esc(o.treats) + '</b></div>' : '') +
      (st ? '<p class="cp-open' + (st.open ? ' is-open' : '') + '">' + esc(st.text) + '</p>' : '') +
      ((p.features || []).length ? '<ul class="cp-chips">' + p.features.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' : '') +
      (story ? '<section class="cp-sec"><h4>Our story</h4><p class="cp-story' + (long && !o.expandStory ? ' is-clamped' : '') + '">' + esc(story) + '</p>' + (long && !o.expandStory ? '<span class="cp-more">read more</span>' : '') + '</section>' : '') +
      ((p.photos || []).length ? '<section class="cp-sec"><h4>Photos</h4><div class="cp-photos">' + p.photos.slice(0, 6).map(function (u, i) { return img(u, 'Photo ' + (i + 1)); }).join('') + '</div></section>' : '') +
      (hasHours(p.hours) ? '<section class="cp-sec"><h4>Opening hours</h4><table class="cp-hours">' + DAYS.map(function (k) {
          return '<tr' + (k === dayKey(now) ? ' class="is-today"' : '') + '><th>' + DAY_NAMES[k].slice(0, 3) + '</th><td>' + esc(ranges(p.hours[k])) + '</td></tr>';
        }).join('') + '</table>' + (p.hours_note ? '<p class="cp-note">' + esc(p.hours_note) + '</p>' : '') + '</section>' : '') +
      (menu.length ? '<section class="cp-sec"><h4>Menu</h4>' + menu.map(function (s) {
          return '<div class="cp-menu"><h5>' + esc(s.section) + '</h5><ul>' + s.items.map(function (it) {
            return '<li><span class="cp-item">' + esc(it.name) + ((it.tags || []).length ? ' <i>' + it.tags.map(function (t) { return esc(t.toUpperCase()); }).join(' ') + '</i>' : '') +
              (it.note ? '<small>' + esc(it.note) + '</small>' : '') + '</span><span class="cp-price">' + esc(money(it.price_minor)) + '</span></li>';
          }).join('') + '</ul></div>';
        }).join('') + '</section>' : '') +
      (linkRows.length ? '<section class="cp-sec"><h4>Find us</h4><ul class="cp-links">' + linkRows.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + ' ↗</b></li>'; }).join('') + '</ul></section>' : '') +
      '<section class="cp-sec"><h4>Recent cupds</h4><ul class="cp-cupds">' +
        '<li><b>oat flat white</b><span>★★★★★ · 2h</span></li><li><b>cortado</b><span>★★★★☆ · yesterday</span></li></ul></section>' +
      '</div></div></div>';
    return h;
  }

  /* A Cupd. Treats card in the app. */
  function card(c) {
    var req = c.required || 8, n = Math.min(c.stamps || 0, req);
    var dots = '';
    for (var i = 0; i < req; i++) dots += '<span class="tc-dot' + (i < n ? ' is-on' : '') + (i === n - 1 && c.justStamped ? ' is-new' : '') + '"></span>';
    var ready = n >= req;
    return '<div class="tc' + (ready ? ' is-ready' : '') + '" data-bg="' + esc(c.bg || '#1F2A24') + '" data-fg="' + esc(c.fg || '#F5F1E8') + '">' +
      '<div class="tc-top"><span class="tc-cafe">' + esc(c.cafe) + '</span><span class="tc-brand">Cupd. Treats</span></div>' +
      '<div class="tc-dots tc-n' + req + '">' + dots + '</div>' +
      '<div class="tc-foot"><span>' + (ready ? 'Reward ready: ' + esc(c.reward) : esc(n + ' of ' + req + ' · ' + (req - n) + ' to ' + String(c.reward).toLowerCase())) + '</span></div></div>';
  }

  /* An Apple Wallet-style pass. In development: not available yet. */
  function pass(c) {
    var req = c.required || 8, n = Math.min(c.stamps || 0, req);
    return '<div class="wp" data-bg="' + esc(c.bg || '#111111') + '" data-fg="' + esc(c.fg || '#F5F1E8') + '">' +
      '<div class="wp-top"><span class="wp-logo">Cupd.</span><span class="wp-field"><small>STAMPS</small>' + n + '/' + req + '</span></div>' +
      '<div class="wp-strip"><small>CUPD. TREATS CARD</small><b>' + esc(c.member || 'Jamie R.') + '</b></div>' +
      '<div class="wp-row"><span><small>NEXT REWARD</small>' + esc(c.reward) + '</span><span><small>CAFÉ</small>' + esc(c.cafe) + '</span></div>' +
      '<div class="wp-code">' + (window.CupdQR ? window.CupdQR.svg('CUPD:DEMO:PASS:' + (c.member || 'jamie'), { margin: 1, alt: 'Demo pass code' }) : '') + '<small>Demo pass · not a real code</small></div></div>';
  }

  /* Apply data-bg / data-fg colours through the CSSOM (CSP-safe). */
  function paint(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-bg]'), function (el) {
      var bg = el.getAttribute('data-bg'), fg = el.getAttribute('data-fg');
      if (/^#[0-9a-f]{6}$/i.test(bg)) el.style.backgroundColor = bg;
      if (/^#[0-9a-f]{6}$/i.test(fg)) el.style.color = fg;
    });
  }

  window.CupdPreview = { cafe: cafe, card: card, pass: pass, paint: paint, esc: esc, money: money, openState: openState, DAYS: DAYS, DAY_NAMES: DAY_NAMES, TAGS: TAGS, nice: nice };
})();
