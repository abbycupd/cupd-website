/* Cupd. Objects: shared script.
 * Collection state, the simulated bag, the Objects bar under the site header,
 * the early-access form (interface only) and the preview state switcher.
 * The site header, footer and mobile menu are the shared ones (site.js).
 * Preview only: no network requests, no payments, nothing stored except the
 * bag contents (product ids, colours, sizes, quantities) in this browser. */
(function () {
  'use strict';

  var cfg = window.CUPD_OBJECTS;
  var CO = (window.CO = { cfg: cfg });
  var BAG_KEY = 'cupd-objects-bag-v1';
  var PREVIEW_KEY = 'cupd-objects-preview-state';
  var SIM_KEY = 'cupd-objects-preview-close';
  var DAY = 864e5;

  /* ---------- Data ---------- */

  CO.products = {};
  cfg.products.forEach(function (p) {
    if (p.colourways && p.colourways.length && !p.images) p.images = p.colourways[0].images;
    CO.products[p.id] = p;
  });
  CO.collections = {};
  cfg.collections.forEach(function (c) { CO.collections[c.id] = c; });
  CO.current = CO.collections[cfg.currentCollection];

  CO.bundle = cfg.products.find(function (p) { return p.includes && p.collection === cfg.currentCollection; }) || null;

  /* A set takes its colour and size options from one of its products. */
  CO.optionSource = function (p) { return CO.products[p.optionsFrom] || p; };
  CO.sizesFor = function (p) { return CO.optionSource(p).sizes || null; };
  CO.colourwaysFor = function (p) { return CO.optionSource(p).colourways || null; };
  CO.colourway = function (p, id) {
    var list = CO.colourwaysFor(p);
    if (!list) return null;
    return list.find(function (c) { return c.id === id; }) || list[0];
  };
  /* Images for a product in a colourway (a set keeps its own images). */
  CO.imagesFor = function (p, colourId) {
    if (p.colourways) return CO.colourway(p, colourId).images;
    return p.images;
  };
  CO.listPrice = function (p) {
    if (!p.includes) return null;
    return p.includes.reduce(function (t, id) { return t + (CO.products[id] ? CO.products[id].price : 0); }, 0);
  };

  /* ---------- Helpers ---------- */

  CO.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  CO.param = function (k) { return new URLSearchParams(location.search).get(k); };
  CO.money = function (n) {
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency', currency: cfg.currency,
      minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2,
    }).format(n);
  };
  CO.date = function (d, withYear) {
    var o = { weekday: 'long', day: 'numeric', month: 'long', timeZone: cfg.timeZone };
    if (withYear) o.year = 'numeric';
    return new Intl.DateTimeFormat(cfg.locale, o).format(d).replace(',', '');
  };
  CO.shortDate = function (d) {
    return new Intl.DateTimeFormat(cfg.locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: cfg.timeZone }).format(d);
  };
  CO.time = function (d) {
    var parts = {};
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: cfg.timeZone })
      .formatToParts(d).forEach(function (x) { parts[x.type] = x.value; });
    var m = parts.minute === '00' ? '' : '.' + parts.minute;
    return parts.hour + m + (parts.dayPeriod || '').toLowerCase().replace(/\s|\./g, '');
  };
  CO.countdown = function (ms) {
    ms = Math.max(0, ms);
    var d = Math.floor(ms / DAY), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return d + 'd ' + pad(h) + 'h ' + pad(m) + 'm';
  };
  CO.title = function (t) { document.title = t; };

  /* ---------- Collection state ---------- */

  CO.previewState = function () {
    if (!cfg.preview || !cfg.preview.showStateSwitcher) return 'auto';
    var q = CO.param('state');
    if (q && /^(auto|coming_soon|open|closed)$/.test(q)) {
      try { sessionStorage.setItem(PREVIEW_KEY, q); } catch (e) {}
      return q;
    }
    try { return sessionStorage.getItem(PREVIEW_KEY) || 'auto'; } catch (e) { return 'auto'; }
  };

  /* Returns { state, opens, closes, simulated } for a collection. */
  CO.status = function (col) {
    var now = Date.now();
    var opens = col.opens ? new Date(col.opens) : null;
    var closes = opens ? new Date(opens.getTime() + (col.windowDays || 7) * DAY) : null;
    var state = col.state || 'auto';
    if (state === 'auto') {
      if (!opens || now < opens) state = 'coming_soon';
      else if (now < closes) state = 'open';
      else state = 'closed';
    }
    var simulated = false;
    var preview = col.id === cfg.currentCollection ? CO.previewState() : 'auto';
    if (preview !== 'auto' && preview !== state) {
      state = preview;
      simulated = true;
      // Keep the countdown believable when previewing "open" outside the window.
      if (state === 'open' && !(now >= opens && now < closes)) {
        var sim;
        try { sim = Number(sessionStorage.getItem(SIM_KEY)); } catch (e) {}
        if (!sim || sim < now) {
          sim = now + 4 * DAY + 6 * 36e5 + 18 * 6e4;
          try { sessionStorage.setItem(SIM_KEY, String(sim)); } catch (e) {}
        }
        closes = new Date(sim);
        opens = new Date(sim - (col.windowDays || 7) * DAY);
      }
    }
    return { state: state, opens: opens, closes: closes, simulated: simulated };
  };

  /* One short line for a collection's state, used across the pages. */
  CO.stateLine = function (col, st) {
    if (st.state === 'open') {
      return 'Pre-orders open. Closes in <span class="ob-count" data-countdown="' + st.closes.toISOString() + '">' + CO.countdown(st.closes - Date.now()) + '</span>.';
    }
    if (st.state === 'coming_soon') {
      return st.opens ? 'Opens ' + CO.esc(CO.date(st.opens)) + ' at ' + CO.esc(CO.time(st.opens)) + '.' : 'Coming soon. No date yet.';
    }
    return 'Closed' + (st.closes ? ' ' + CO.esc(CO.shortDate(st.closes)) : '') + '. Made once, not made again.';
  };

  CO.fill = function (text, col, st) {
    return text
      .replace('{opens}', st.opens ? CO.date(st.opens) + ' at ' + CO.time(st.opens) : 'on a date we’ll announce')
      .replace('{closes}', st.closes ? CO.date(st.closes) + ' at ' + CO.time(st.closes) : 'seven days later')
      .replace('{dispatch}', col.dispatch || 'shortly after')
      .replace('{production}', col.productionWeeks || 'a few weeks');
  };

  /* ---------- Bag (simulated, this browser only) ---------- */

  var bag = (function () {
    var items = [];
    try { items = JSON.parse(localStorage.getItem(BAG_KEY) || '[]'); } catch (e) {}
    if (!Array.isArray(items)) items = [];
    items = items.filter(function (i) {
      var p = i && CO.products[i.id];
      if (!p || !(i.qty > 0)) return false;
      var cw = CO.colourwaysFor(p);
      if (cw && !cw.some(function (c) { return c.id === i.colour; })) return false;
      var sz = CO.sizesFor(p);
      return sz ? sz.indexOf(i.size) !== -1 : true;
    });
    var subs = [];
    function save() {
      try { localStorage.setItem(BAG_KEY, JSON.stringify(items)); } catch (e) {}
      subs.forEach(function (f) { f(); });
    }
    function key(i) { return i.id + '|' + (i.colour || '') + '|' + (i.size || ''); }
    return {
      items: function () { return items.slice(); },
      count: function () { return items.reduce(function (t, i) { return t + i.qty; }, 0); },
      subtotal: function () { return items.reduce(function (t, i) { return t + CO.products[i.id].price * i.qty; }, 0); },
      add: function (id, size, qty, colour) {
        var k = key({ id: id, size: size, colour: colour });
        var found = items.find(function (i) { return key(i) === k; });
        if (found) found.qty = Math.min(9, found.qty + (qty || 1));
        else items.push({ id: id, colour: colour || null, size: size || null, qty: qty || 1 });
        save();
        return k;
      },
      setQty: function (k, qty) {
        items = items.map(function (i) { if (key(i) === k) i.qty = Math.max(0, Math.min(9, qty)); return i; })
          .filter(function (i) { return i.qty > 0; });
        save();
      },
      remove: function (k) { items = items.filter(function (i) { return key(i) !== k; }); save(); },
      clear: function () { items = []; save(); },
      key: key,
      subscribe: function (f) { subs.push(f); },
    };
  })();
  CO.bag = bag;

  /* ---------- Images ---------- */

  CO.img = function (im, opts) {
    opts = opts || {};
    return '<img src="' + CO.esc(im.src) + '" alt="' + (opts.decorative ? '' : CO.esc(im.alt)) + '"' +
      ' width="800" height="1000"' +
      (opts.eager ? ' fetchpriority="high"' : ' loading="lazy"') + ' decoding="async">';
  };

  /* ---------- Dialog (the bag) ---------- */

  function lock() { document.documentElement.classList.toggle('ob-locked', !!document.querySelector('dialog[open]')); }
  CO.open = function (d) {
    if (d.open) return;
    d.classList.remove('is-closing');
    d.showModal();
    lock();
  };
  CO.close = function (d) {
    if (!d.open || d.classList.contains('is-closing')) return;
    d.classList.add('is-closing');
    var finish = function () {
      if (!d.classList.contains('is-closing')) return;
      d.classList.remove('is-closing');
      d.close();
      lock();
    };
    d.addEventListener('animationend', finish, { once: true });
    setTimeout(finish, 400);
  };
  function wireDialog(d) {
    d.addEventListener('cancel', function (e) { e.preventDefault(); CO.close(d); });
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-close]')) CO.close(d);
    });
  }

  /* ---------- The Objects bar, under the site header ---------- */

  function bar(active) {
    var cur = function (k) { return active === k ? ' aria-current="page"' : ''; };
    return '<div class="wrap ob-bar-inner">' +
      '<a class="ob-bar-name" href="/objects/"' + cur('collection') + '>Objects</a>' +
      (cfg.preview && cfg.preview.label ? '<span class="ob-tag">' + CO.esc(cfg.preview.label) + '</span>' : '') +
      '<span class="ob-bar-links">' +
        '<a href="/objects/archive/"' + cur('archive') + '>Archive</a>' +
        '<button type="button" data-open-bag aria-haspopup="dialog">Bag (<span class="ob-bag-count">' + bag.count() + '</span>)</button>' +
      '</span></div>';
  }

  /* ---------- Early access (interface only: nothing is sent or kept) ---------- */

  CO.signupForm = function (idSuffix) {
    var id = 'ea-' + idSuffix;
    return '' +
      '<form class="ob-signup" data-signup novalidate>' +
        '<label class="visually-hidden" for="' + id + '">Email address</label>' +
        '<div class="ob-field"><input id="' + id + '" type="email" name="email" placeholder="Email address" autocomplete="off" required>' +
          '<button class="btn" type="submit">Sign up</button></div>' +
        '<label class="ob-check"><input type="checkbox" name="consent" required> <span>Email me when a collection opens and before it closes. Unsubscribe at any time.</span></label>' +
        '<p class="ob-msg" role="status" aria-live="polite"></p>' +
        '<p class="ob-fine">Preview: nothing you enter here is sent or kept.</p>' +
      '</form>';
  };

  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-signup]');
    if (!f) return;
    e.preventDefault();
    var msg = f.querySelector('.ob-msg');
    var email = f.email.value.trim();
    msg.classList.remove('is-ok');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = 'Please enter a valid email address.'; f.email.focus(); return; }
    if (!f.consent.checked) { msg.textContent = 'Please tick the box to confirm.'; f.consent.focus(); return; }
    f.reset(); // nothing is kept
    msg.classList.add('is-ok');
    msg.textContent = cfg.earlyAccess.success;
  });

  /* ---------- Bag drawer ---------- */

  var bagState = { view: 'list', highlight: null, ref: null };

  function bagLine(i) {
    var p = CO.products[i.id], k = bag.key(i);
    var cw = CO.colourway(p, i.colour);
    var meta = [];
    if (cw) meta.push(p.optionsFrom ? cw.name + ' tee' : cw.name);
    meta.push(i.size ? 'Size ' + i.size : 'One size');
    var href = '/objects/product/?id=' + encodeURIComponent(p.id) + (cw ? '&colour=' + encodeURIComponent(cw.id) : '');
    return '' +
      '<div class="ob-line' + (bagState.highlight === k ? ' is-new' : '') + '">' +
        '<a class="ob-ph" href="' + href + '" tabindex="-1">' + CO.img(CO.imagesFor(p, i.colour)[0], { decorative: true }) + '</a>' +
        '<div><a class="ob-line-name" href="' + href + '">' + CO.esc(p.name) + '</a>' +
          '<div class="ob-line-meta">' + CO.esc(meta.join(' · ')) + '</div>' +
          '<div class="ob-line-ctrl">' +
            '<span class="ob-qty"><button type="button" data-qty="' + CO.esc(k) + '" data-d="-1" aria-label="One fewer ' + CO.esc(p.name) + '">−</button>' +
            '<span>' + i.qty + '</span>' +
            '<button type="button" data-qty="' + CO.esc(k) + '" data-d="1" aria-label="One more ' + CO.esc(p.name) + '">+</button></span>' +
            '<button class="ob-link" type="button" data-remove="' + CO.esc(k) + '">Remove</button>' +
          '</div></div>' +
        '<div class="ob-line-price">' + CO.money(p.price * i.qty) + '</div>' +
      '</div>';
  }

  function upsell(items) {
    var set = CO.bundle;
    if (!set) return '';
    var has = function (id) { return items.some(function (i) { return i.id === id; }); };
    if (!set.includes.every(has)) return '';
    var saving = CO.listPrice(set) - set.price;
    if (saving <= 0) return '';
    return '<div class="ob-upsell"><p>You have all three. ' + CO.esc(set.name) + ' is ' +
      CO.money(set.price) + ', ' + CO.money(saving) + ' less.</p>' +
      '<button class="ob-link" type="button" data-swap>Switch to ' + CO.esc(set.name) + '</button></div>';
  }

  function swapToSet() {
    var set = CO.bundle;
    var items = bag.items();
    var tee = items.find(function (i) { return i.id === set.optionsFrom; });
    set.includes.forEach(function (id) {
      var line = items.find(function (i) { return i.id === id; });
      if (line) bag.setQty(bag.key(line), line.qty - 1);
    });
    bagState.highlight = bag.add(set.id, tee ? tee.size : null, 1, tee ? tee.colour : null);
  }

  function renderBag() {
    var d = document.getElementById('co-bag');
    if (!d) return;
    var items = bag.items();
    var col = CO.current, st = CO.status(col);
    document.querySelectorAll('.ob-bag-count').forEach(function (n) { n.textContent = bag.count(); });
    var body, foot = '';

    if (bagState.view === 'confirm') {
      body = '<div class="ob-empty"><p class="ob-h">Thanks. Your order is in.</p>' +
        '<p>Reference ' + CO.esc(bagState.ref) + '. Making starts when the window closes on ' +
        CO.esc(CO.date(st.closes)) + ', and orders are dispatched ' + CO.esc(col.dispatch) + '.</p>' +
        '<p class="ob-fine">Simulated. Nothing was charged and no details were taken.</p>' +
        '<button class="btn btn-ghost" type="button" data-close>Keep looking</button></div>';
    } else if (!items.length) {
      body = '<div class="ob-empty"><p class="ob-h">Your bag is empty.</p>' +
        '<a class="btn btn-ghost" href="/objects/#objects" data-close>See ' + CO.esc(col.title) + '</a></div>';
    } else {
      body = items.map(bagLine).join('') + upsell(items);
      var gate = '';
      if (st.state === 'open') {
        gate = bagState.view === 'checkout'
          ? '<div class="ob-notice" role="alert"><p>Checkout isn’t switched on. This is a preview: no payment can be taken and no details are collected.</p>' +
            '<button class="btn ob-block" type="button" data-simulate>Simulate a pre-order</button>' +
            '<button class="ob-link" type="button" data-back>Back to bag</button></div>'
          : '<button class="btn ob-block" type="button" data-checkout>Checkout <span class="arrow" aria-hidden="true">→</span></button>';
      } else if (st.state === 'coming_soon') {
        gate = '<button class="btn ob-block" type="button" disabled>' + (st.opens ? 'Opens ' + CO.esc(CO.date(st.opens)) : 'Not open yet') + '</button>';
      } else {
        gate = '<button class="btn ob-block" type="button" disabled>' + CO.esc(col.title) + ' has closed</button>';
      }
      foot = '<div class="ob-totals"><div><span>Subtotal</span><span>' + CO.money(bag.subtotal()) + '</span></div>' +
        '<div class="ob-muted"><span>Delivery</span><span>At checkout</span></div></div>' +
        '<p class="ob-fine">Pre-order. Made to order and dispatched ' + CO.esc(col.dispatch) + '.</p>' + gate;
    }

    d.querySelector('.ob-drawer-title').textContent = 'Bag (' + bag.count() + ')';
    d.querySelector('.ob-drawer-body').innerHTML = body;
    var f = d.querySelector('.ob-drawer-foot');
    f.innerHTML = foot;
    f.hidden = !foot;
  }

  CO.openBag = function (highlightKey) {
    bagState.view = 'list';
    bagState.highlight = highlightKey || null;
    renderBag();
    CO.open(document.getElementById('co-bag'));
  };

  function drawer() {
    return '<dialog class="ob-drawer" id="co-bag" aria-labelledby="co-bag-title"><div class="ob-drawer-in">' +
      '<div class="ob-drawer-head"><h2 class="ob-drawer-title" id="co-bag-title">Bag</h2><button class="ob-link" type="button" data-close>Close</button></div>' +
      '<div class="ob-drawer-body"></div><div class="ob-drawer-foot"></div>' +
      '</div></dialog>';
  }

  function previewSwitcher() {
    if (!cfg.preview || !cfg.preview.showStateSwitcher) return '';
    var cur = CO.previewState();
    var opts = [['auto', 'Default'], ['coming_soon', 'Soon'], ['open', 'Open'], ['closed', 'Closed']];
    return '<div class="ob-switch" role="group" aria-label="Preview: collection state"><span>Preview state</span>' +
      opts.map(function (o) {
        return '<button type="button" data-preview="' + o[0] + '" aria-pressed="' + (cur === o[0]) + '">' + o[1] + '</button>';
      }).join('') + '</div>';
  }

  /* ---------- Boot ---------- */

  CO.mount = function (active) {
    var b = document.getElementById('co-bar');
    if (b) b.innerHTML = bar(active);
    document.body.insertAdjacentHTML('beforeend', drawer() + previewSwitcher());
    wireDialog(document.getElementById('co-bag'));
    bag.subscribe(renderBag);
    renderBag();
  };

  document.addEventListener('click', function (e) {
    var t = e.target.closest('button, a');
    if (!t) return;
    if (t.hasAttribute('data-open-bag')) { CO.openBag(); return; }
    if (t.hasAttribute('data-qty')) {
      var k = t.getAttribute('data-qty');
      var line = bag.items().find(function (i) { return bag.key(i) === k; });
      if (line) bag.setQty(k, line.qty + Number(t.getAttribute('data-d')));
    } else if (t.hasAttribute('data-remove')) {
      bag.remove(t.getAttribute('data-remove'));
    } else if (t.hasAttribute('data-swap')) {
      swapToSet();
    } else if (t.hasAttribute('data-checkout')) {
      bagState.view = 'checkout'; renderBag();
      var s = document.querySelector('[data-simulate]'); if (s) s.focus();
    } else if (t.hasAttribute('data-back')) {
      bagState.view = 'list'; renderBag();
    } else if (t.hasAttribute('data-simulate')) {
      bagState.ref = 'CO-' + CO.current.id + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
      bagState.view = 'confirm';
      bag.clear(); // triggers renderBag
    } else if (t.hasAttribute('data-preview')) {
      try {
        sessionStorage.setItem(PREVIEW_KEY, t.getAttribute('data-preview'));
        sessionStorage.removeItem(SIM_KEY);
      } catch (err) {}
      var u = new URL(location.href); u.searchParams.delete('state');
      location.replace(u.toString());
    }
  });

  // A link inside the bag still navigates; the drawer closes first.
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a[data-close]');
    if (a) { var d = a.closest('dialog'); if (d) CO.close(d); }
  }, true);

  // Countdowns tick quietly; reload when a window opens or closes.
  setInterval(function () {
    document.querySelectorAll('[data-countdown]').forEach(function (el) {
      var left = new Date(el.getAttribute('data-countdown')) - Date.now();
      el.textContent = CO.countdown(left);
      if (left <= 0 && !document.querySelector('dialog[open]')) location.reload();
    });
  }, 15000);

  // Keep the bag in step across tabs.
  window.addEventListener('storage', function (e) { if (e.key === BAG_KEY) location.reload(); });
})();
