/* ==========================================================================
   Cupd. café previews
   --------------------------------------------------------------------------
   One renderer for how a café looks inside the Cupd. app, used by the For
   cafés pages, the public demo and the management dashboard, so every
   preview matches. Returns HTML strings; no inline styles (CSP-safe), sizes
   and colours are applied afterwards with CupdPreview.paint(root).

   The café page layout follows the app's existing café screen (name,
   claimed mark, address, rating out of 10, cupd counts, recent cupds) with
   the owner sections from contract §7 and §8: cover and logo, description,
   story, photos, menu photos and PDFs, coffee, dietary options and
   amenities, opening hours and links. Empty sections are left out.
   ========================================================================== */
(function () {
  'use strict';

  /* Days follow the contract: 1 = Monday … 7 = Sunday. */
  var DAY_NAMES = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' };
  var DIETARY = { oat_milk: 'Oat milk', soy_milk: 'Soy milk', almond_milk: 'Almond milk', coconut_milk: 'Coconut milk', lactose_free_milk: 'Lactose-free milk', decaf: 'Decaf',
    vegan_food: 'Vegan food', vegetarian_food: 'Vegetarian food', gluten_free_food: 'Gluten-free food', dairy_free_food: 'Dairy-free food' };
  var AMENITIES = { wifi: 'Wi-Fi', power_sockets: 'Power sockets', outdoor_seating: 'Outdoor seating', dog_friendly: 'Dog friendly', step_free_access: 'Step-free access',
    accessible_toilet: 'Accessible toilet', baby_changing: 'Baby changing', laptop_friendly: 'Laptop friendly', takeaway_only: 'Takeaway only', reusable_cup_discount: 'Reusable cup discount' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* Only our sample art, local uploads and Supabase Storage can be shown. */
  function safeUrl(u) {
    u = String(u || '');
    return /^(\/cafes\/assets\/photos\/[a-z-]+\.svg|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+|blob:[^"'<>\s]+|https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/[^"'<>\s]+)$/.test(u) ? u : '';
  }
  function img(u, alt, cls) {
    var s = safeUrl(u);
    return s ? '<img' + (cls ? ' class="' + cls + '"' : '') + ' src="' + esc(s) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async">' : '';
  }
  function isoDay(d) { return ((d.getDay() + 6) % 7) + 1; }
  function mins(t) { return +t.slice(0, 2) * 60 + +t.slice(3, 5); }
  function nice(t) {
    var h = +t.slice(0, 2), m = t.slice(3, 5);
    if (h === 0 && m === '00') return 'midnight';
    var ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
    return h + (m === '00' ? '' : ':' + m) + ap;
  }
  function slots(hours, day) { return ((hours && hours.weekly) || []).filter(function (x) { return x.day === day; }); }
  function dayText(hours, day) {
    var r = slots(hours, day);
    return r.length ? r.map(function (x) { return nice(x.opens) + '–' + nice(x.closes); }).join(', ') : 'Closed';
  }
  function hasHours(h) { return !!h && !!h.weekly && h.weekly.length > 0; }

  /* "Open now · until 5pm" / "Closed · opens 8:30am tomorrow". A closing
     time earlier than the opening time means it closes after midnight. */
  function openState(hours, now) {
    if (!hasHours(hours)) return null;
    now = now || new Date();
    var d = isoDay(now), t = now.getHours() * 60 + now.getMinutes(), prev = d === 1 ? 7 : d - 1, i, x;
    var late = slots(hours, prev).filter(function (s) { return mins(s.closes) < mins(s.opens); });
    for (i = 0; i < late.length; i++) if (t < mins(late[i].closes)) return { open: true, text: 'Open now · until ' + nice(late[i].closes) };
    var today = slots(hours, d);
    for (i = 0; i < today.length; i++) {
      x = today[i];
      var o = mins(x.opens), c = mins(x.closes), overnight = c < o;
      if (t >= o && (overnight || t < c)) return { open: true, text: 'Open now · until ' + nice(x.closes) };
    }
    for (i = 0; i < today.length; i++) if (t < mins(today[i].opens)) return { open: false, text: 'Closed · opens ' + nice(today[i].opens) };
    for (var k = 1; k <= 7; k++) {
      var nd = ((d - 1 + k) % 7) + 1, r = slots(hours, nd);
      if (r.length) return { open: false, text: 'Closed · opens ' + nice(r[0].opens) + ' ' + (k === 1 ? 'tomorrow' : DAY_NAMES[nd]) };
    }
    return null;
  }
  function host(u) { return String(u || '').replace(/^https:\/\//, '').replace(/\/$/, ''); }

  /* The café screen, as a phone. `p` is the shape get_cafe_public_profile
     returns (contract §9): { cafe_name, cafe_address, claimed, owner, media,
     stats }. `owner` is null for a café nobody has claimed. Empty sections
     are left out. */
  function cafe(p, o) {
    o = o || {};
    var now = o.now || new Date();
    var f = p.owner || {}, media = p.media || [], stats = p.stats || {};
    var name = p.cafe_name || p.name || 'Your café', addr = p.cafe_address || p.address;
    var claimed = p.claimed !== false;
    var of = function (k) { return media.filter(function (m) { return m.kind === k; }).sort(function (a, b) { return a.sort - b.sort; }); };
    var cover = of('cover')[0], logo = of('logo')[0], gallery = of('gallery'), menus = of('menu_image').concat(of('menu_pdf')).sort(function (a, b) { return a.sort - b.sort; });
    var st = openState(f.opening_hours, now);
    var so = f.socials || {}, linkRows = [];
    if (f.website_url) linkRows.push(['Website', host(f.website_url)]);
    if (so.instagram) linkRows.push(['Instagram', '@' + so.instagram]);
    if (so.tiktok) linkRows.push(['TikTok', '@' + so.tiktok]);
    if (so.facebook) linkRows.push(['Facebook', so.facebook]);
    if (so.x) linkRows.push(['X', '@' + so.x]);
    if (f.contact_phone) linkRows.push(['Call', f.contact_phone]);
    if (f.contact_email) linkRows.push(['Email', f.contact_email]);
    var chips = (f.dietary_options || []).map(function (k) { return DIETARY[k]; }).concat((f.amenities || []).map(function (k) { return AMENITIES[k]; })).filter(Boolean);
    var coffee = f.coffee || {}, roasters = coffee.roasters || [], beans = coffee.beans || [];
    var story = String(f.story || ''), long = story.length > 220;
    var rating = stats.rating && typeof stats.rating === 'object' ? stats.rating.average : stats.rating;
    var today = isoDay(now);

    var h = '<div class="cp-phone' + (o.size ? ' cp-' + o.size : '') + '"' + (o.label ? ' role="img" aria-label="' + esc(o.label) + '"' : '') + '><div class="cp-screen"' + (o.label ? ' aria-hidden="true"' : '') + '>' +
      '<div class="cp-status"><span>9:41</span><span class="cp-status-r">▮▮▮ ◔</span></div>' +
      '<div class="cp-bar"><span>‹ back</span><span class="cp-want">☆ want to try</span></div>' +
      '<div class="cp-scroll">' +
      (cover ? '<div class="cp-cover">' + img(cover.url, 'Cover photo of ' + name) + '</div>' : '') +
      '<div class="cp-head">' + (logo ? '<span class="cp-logo">' + img(logo.url, name + ' logo') + '</span>' : '') +
        '<div><h3 class="cp-name">' + esc(name) + (claimed ? ' <span class="cp-tick" title="claimed café">✓</span>' : '') + '</h3>' +
        (addr ? '<p class="cp-addr">' + esc(addr) + '</p>' : '') +
        (claimed ? '<p class="cp-claimed">claimed café</p>' : '') + '</div></div>' +
      (f.description ? '<p class="cp-tagline">' + esc(f.description) + '</p>' : '') +
      '<dl class="cp-stats"><div><dt>avg rating</dt><dd>' + (rating != null ? esc(Number(rating).toFixed(1)) + '<small>/10</small>' : '—') + '</dd></div>' +
        '<div><dt>cupds</dt><dd>' + esc(stats.cupds != null ? stats.cupds : '—') + '</dd></div>' +
        '<div><dt>people</dt><dd>' + esc(stats.people != null ? stats.people : '—') + '</dd></div></dl>' +
      (o.treats ? '<div class="cp-treats"><span>Cupd. Treats</span><b>' + esc(o.treats) + '</b></div>' : '') +
      (st ? '<p class="cp-open' + (st.open ? ' is-open' : '') + '">' + esc(st.text) + '</p>' : '') +
      (chips.length ? '<ul class="cp-chips">' + chips.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' : '') +
      (story ? '<section class="cp-sec"><h4>Our story</h4><p class="cp-story' + (long && !o.expandStory ? ' is-clamped' : '') + '">' + esc(story) + '</p>' + (long && !o.expandStory ? '<span class="cp-more">read more</span>' : '') + '</section>' : '') +
      (gallery.length ? '<section class="cp-sec"><h4>Photos</h4><div class="cp-photos">' + gallery.slice(0, 6).map(function (m, i) { return img(m.url, m.caption || 'Photo ' + (i + 1)); }).join('') + '</div>' +
        (gallery.length > 6 ? '<p class="cp-note">+' + (gallery.length - 6) + ' more</p>' : '') + '</section>' : '') +
      (menus.length ? '<section class="cp-sec"><h4>Menu</h4><div class="cp-menus">' + menus.map(function (m) {
          return m.kind === 'menu_pdf'
            ? '<span class="cp-pdf"><b>PDF</b>' + esc(m.caption || 'Menu') + ' ↓</span>'
            : '<span class="cp-menuimg">' + img(m.url, m.caption || 'Menu') + (m.caption ? '<small>' + esc(m.caption) + '</small>' : '') + '</span>';
        }).join('') + '</div></section>' : '') +
      (roasters.length || beans.length ? '<section class="cp-sec"><h4>Our coffee</h4>' +
        (roasters.length ? '<p class="cp-roasters">Roasted by ' + roasters.map(function (r) { return '<b>' + esc(r.name) + '</b>'; }).join(', ') + '</p>' : '') +
        (beans.length ? '<ul class="cp-beans">' + beans.map(function (b) {
          return '<li><b>' + esc(b.name) + '</b>' + ([b.origin, b.roaster].filter(Boolean).length ? '<small>' + esc([b.origin, b.roaster].filter(Boolean).join(' · ')) + '</small>' : '') + (b.notes ? '<i>' + esc(b.notes) + '</i>' : '') + '</li>';
        }).join('') + '</ul>' : '') + '</section>' : '') +
      (hasHours(f.opening_hours) ? '<section class="cp-sec"><h4>Opening hours</h4><table class="cp-hours">' + [1, 2, 3, 4, 5, 6, 7].map(function (d) {
          return '<tr' + (d === today ? ' class="is-today"' : '') + '><th>' + DAY_NAMES[d].slice(0, 3) + '</th><td>' + esc(dayText(f.opening_hours, d)) + '</td></tr>';
        }).join('') + '</table>' + (f.opening_hours.notes ? '<p class="cp-note">' + esc(f.opening_hours.notes) + '</p>' : '') + '</section>' : '') +
      (linkRows.length ? '<section class="cp-sec"><h4>Find us</h4><ul class="cp-links">' + linkRows.map(function (r) { return '<li><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + ' ↗</b></li>'; }).join('') + '</ul></section>' : '') +
      '<section class="cp-sec"><h4>Recent cupds</h4><ul class="cp-cupds">' +
        '<li><b>oat flat white</b><span>9/10 · 2h</span></li><li><b>cortado</b><span>8/10 · yesterday</span></li></ul></section>' +
      '</div></div></div>';
    return h;
  }

  /* A Cupd. Treats card in the app. Where the page loads the card renderer
     (business/assets/app/treats-card.js + vendor/mdi-card-icons.js), paint()
     swaps this for the card drawn to card-design-spec v1, exactly as the app
     and the dashboard preview draw it. The markup below is the fallback.
     c.bg / c.fg are the card and stamp (accent) colours. */
  function card(c) {
    var req = c.required || 8, n = Math.min(c.stamps || 0, req);
    var spec = { cafeName: c.cafe, programmeName: c.programme || 'Cupd. Treats', stampsRequired: req, balance: n,
      rewards: [{ name: c.reward, stamps_cost: req }], width: c.width || 320, fresh: !!c.justStamped,
      design: { card_colour: c.bg || '#F5F1E8', accent_colour: c.fg || '#263A4C', stamp_icon: c.icon || 'cup', reward_text: c.rewardText || null } };
    return '<div class="tc-mount" data-tcard="' + esc(JSON.stringify(spec)) + '">' + fallbackCard(c, req, n) + '</div>';
  }
  function fallbackCard(c, req, n) {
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

  /* Apply data-bg / data-fg colours through the CSSOM (CSP-safe), and draw
     spec cards where the renderer is loaded. */
  function paint(root) {
    if (window.CupdTreatsCard && window.CupdCardIcons) {
      Array.prototype.forEach.call((root || document).querySelectorAll('[data-tcard]'), function (el) {
        var o; try { o = JSON.parse(el.getAttribute('data-tcard')); } catch (e) { return; }
        el.removeAttribute('data-tcard');
        var w = el.clientWidth || (el.parentNode && el.parentNode.clientWidth) || o.width;
        o.width = Math.max(240, Math.min(o.width, w));
        var cardEl = window.CupdTreatsCard.render(o);
        if (o.fresh) { var on = cardEl.querySelectorAll('.tc-stamp.is-on'); if (on.length) on[on.length - 1].classList.add('tc-new'); }
        el.textContent = '';
        el.appendChild(cardEl);
        el.classList.add('is-drawn');
      });
    }
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-bg]'), function (el) {
      var bg = el.getAttribute('data-bg'), fg = el.getAttribute('data-fg');
      if (/^#[0-9a-f]{6}$/i.test(bg)) el.style.backgroundColor = bg;
      if (/^#[0-9a-f]{6}$/i.test(fg)) el.style.color = fg;
    });
  }

  window.CupdPreview = { cafe: cafe, card: card, pass: pass, paint: paint, esc: esc, safeUrl: safeUrl, openState: openState, nice: nice, dayText: dayText,
    DAY_NAMES: DAY_NAMES, DIETARY: DIETARY, AMENITIES: AMENITIES };
})();
