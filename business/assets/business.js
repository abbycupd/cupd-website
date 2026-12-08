/* Cupd. Business — shared behaviour for every /business/ page.
   No network requests. Everything degrades to readable static HTML. */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  var Biz = (window.CupdBiz = window.CupdBiz || {});
  Biz.isLocal = isLocal;
  Biz.reduceMotion = reduceMotion;
  Biz.devbarExtras = Biz.devbarExtras || [];

  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- registered users (site-wide config) ---------- */
  function registeredUsers() {
    var el = document.querySelector('[data-registered-users]');
    var ru = window.CUPD_SITE && window.CUPD_SITE.registeredUsers;
    if (!el || !ru || typeof ru.count !== 'number' || !ru.asOf || ru.count <= 0) return;
    var n = ru.count.toLocaleString('en-GB');
    var d = new Date(ru.asOf + 'T12:00:00Z');
    if (isNaN(d)) return;
    var when = d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    el.textContent = n + ' registered Cupd. users as of ' + when + '.';
    el.hidden = false;
  }

  /* ---------- decorative QR codes (not scannable) ---------- */
  function seeded(seed) {
    var h = 2166136261;
    for (var i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h += 0x6D2B79F5;
      var t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function qrSvg(seed) {
    var N = 25, rnd = seeded(seed), cells = '';
    function inFinder(x, y) {
      return (x < 8 && y < 8) || (x > N - 9 && y < 8) || (x < 8 && y > N - 9);
    }
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        if (inFinder(x, y)) continue;
        if (rnd() > 0.52) cells += 'M' + x + ' ' + y + 'h1v1h-1z';
      }
    }
    function finder(x, y) {
      return 'M' + x + ' ' + y + 'h7v7h-7zM' + (x + 1) + ' ' + (y + 1) + 'v5h5v-5z' +
        'M' + (x + 2) + ' ' + (y + 2) + 'h3v3h-3z';
    }
    return '<svg viewBox="-1 -1 27 27" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" shape-rendering="crispEdges">' +
      '<path fill="#111111" fill-rule="evenodd" d="' + finder(0, 0) + finder(N - 7, 0) + finder(0, N - 7) + cells + '"/></svg>';
  }
  Biz.renderQr = function (root) {
    $$('[data-qr]', root).forEach(function (el) {
      if (!el.firstChild) el.innerHTML = qrSvg('cupd-' + el.getAttribute('data-qr'));
    });
  };

  /* ---------- stamp cards ---------- */
  Biz.renderStamps = function (root) {
    $$('.stamps[data-stamps]', root).forEach(function (card) {
      var on = parseInt(card.getAttribute('data-stamps'), 10) || 0;
      var animate = card.hasAttribute('data-animate') && !reduceMotion;
      $$('i', card).forEach(function (s, i) {
        s.classList.toggle('on', i < on);
        if (animate && i < on) s.style.animationDelay = (0.45 + i * 0.12) + 's';
      });
    });
  };

  /* ---------- reveal on scroll ---------- */
  function reveal() {
    var els = $$('[data-reveal]');
    if (reduceMotion || !('IntersectionObserver' in window)) return;
    var vh = window.innerHeight;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('reveal-in');
        e.target.classList.remove('reveal-pending');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (el) {
      // Only hide what is below the fold, so nothing on screen flashes.
      if (el.getBoundingClientRect().top > vh * 0.92) {
        el.classList.add('reveal-pending');
        io.observe(el);
      }
    });
  }

  /* ---------- how-it-works tabs (WAI-ARIA tabs pattern) ---------- */
  function tabs() {
    var list = document.querySelector('.how-steps[role="tablist"]');
    if (!list) return;
    var tabsEls = $$('[role="tab"]', list);
    var how = list.closest('.how');
    var capT = how && how.querySelector('.how-caption-t');
    var capD = how && how.querySelector('.how-caption-d');
    if (how) how.classList.add('js-tabs');

    function select(tab, focus) {
      if (capT) capT.textContent = tab.querySelector('.how-t').textContent;
      if (capD) capD.textContent = tab.querySelector('.how-d').textContent;
      tabsEls.forEach(function (t) {
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (!panel) return;
        if (on) {
          panel.hidden = false;
          panel.classList.remove('screen-in');
          void panel.offsetWidth; // restart the entrance animation
          panel.classList.add('screen-in');
        } else {
          panel.hidden = true;
        }
      });
      if (focus) tab.focus();
    }

    select(tabsEls.filter(function (t) { return t.getAttribute('aria-selected') === 'true'; })[0] || tabsEls[0], false);

    tabsEls.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t, false); });
      t.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = tabsEls[(i + 1) % tabsEls.length];
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = tabsEls[(i - 1 + tabsEls.length) % tabsEls.length];
        else if (e.key === 'Home') next = tabsEls[0];
        else if (e.key === 'End') next = tabsEls[tabsEls.length - 1];
        if (next) { e.preventDefault(); select(next, true); }
      });
    });
  }

  /* ---------- local review toolbar ---------- */
  function devbar() {
    if (!isLocal) return;
    var d = document.createElement('details');
    d.className = 'devbar';
    d.innerHTML =
      '<summary>prototype · local review</summary>' +
      '<div class="devbar-body">' +
      '<p>Only shown on localhost.</p>' +
      '<div class="devbar-links">' +
      '<a href="/business/">landing</a>' +
      '<a href="/business/apply/">apply</a>' +
      '<a href="/business/login/">sign in</a>' +
      '<a href="/business/app/">dashboard</a>' +
      '<a href="/business/scan/">scanner</a>' +
      '<a href="/business/scan/dev-codes/">dev codes</a>' +
      '<a href="/?preview-business-links">home (links on)</a>' +
      '</div></div>';
    var body = d.querySelector('.devbar-body');
    Biz.devbarExtras.forEach(function (fn) { try { fn(body); } catch (e) {} });
    document.body.appendChild(d);
  }

  /* ---------- product stages + prices (from config.js) ---------- */
  function stages() {
    var c = window.CUPD_BUSINESS;
    if (!c || !c.products) return;
    $$('[data-product-stage]').forEach(function (el) {
      var p = c.products[el.getAttribute('data-product-stage')];
      if (!p || !c.stages[p.stage]) return;
      el.setAttribute('data-stage', p.stage);
      el.textContent = c.stages[p.stage];
    });
  }
  Biz.money = function (pence) {
    if (pence === 0) return 'free';
    return '£' + (pence % 100 === 0 ? String(pence / 100) : (pence / 100).toFixed(2));
  };
  function prices() {
    var pr = window.CUPD_BUSINESS && window.CUPD_BUSINESS.pricing;
    if (!pr) return;
    $$('[data-price]').forEach(function (el) {
      var key = el.getAttribute('data-price');
      var item = pr.plans[key] || pr.adPackages[key];
      if (item && typeof item.amount === 'number') el.textContent = Biz.money(item.amount);
    });
  }

  /* ---------- charts: drawn from their own data tables ----------
     <div class="bars-chart" data-chart="stamps"></div>
     <table data-chart-source="stamps"> rows: label | value </table>
     The table stays in the page (inside "view as table") as the
     accessible version; the bars are aria-hidden duplicates of it. */
  function charts() {
    $$('[data-chart]').forEach(function (box) {
      var name = box.getAttribute('data-chart');
      var table = document.querySelector('table[data-chart-source="' + name + '"]');
      if (!table) return;
      var unit = box.getAttribute('data-unit') || '';
      var rows = $$('tbody tr', table).map(function (tr) {
        var c = tr.children;
        return { label: c[0].textContent.trim(), value: Number(c[1].textContent.replace(/[^0-9.]/g, '')) };
      });
      var max = Math.max.apply(null, rows.map(function (r) { return r.value; })) || 1;
      var every = parseInt(box.getAttribute('data-label-every') || '1', 10);
      var horizontal = box.classList.contains('hbars');
      box.setAttribute('aria-hidden', 'true');
      box.innerHTML = rows.map(function (r, i) {
        var pct = Math.round((r.value / max) * 100);
        if (horizontal) {
          return '<div class="hbar"><span>' + r.label + '</span><span class="hbar-track"><i style-pct="' + pct + '"></i></span><span class="hbar-v">' + r.value.toLocaleString('en-GB') + unit + '</span></div>';
        }
        return '<span class="bar' + (pct > 80 ? ' tall' : '') + '"><i style-pct="' + pct + '"></i><span class="tip">' + r.label + ': ' + r.value.toLocaleString('en-GB') + unit + '</span></span>';
      }).join('');
      // CSP forbids inline style attributes; set sizes through the CSSOM.
      $$('[style-pct]', box).forEach(function (i) {
        var p = i.getAttribute('style-pct') + '%';
        if (horizontal) i.style.width = p; else i.style.height = p;
        i.removeAttribute('style-pct');
      });
      var axis = box.nextElementSibling;
      if (!horizontal && axis && axis.classList.contains('bars-x')) {
        axis.setAttribute('aria-hidden', 'true');
        axis.innerHTML = rows.map(function (r, i) { return '<span>' + (i % every === 0 ? r.label.split(' ')[0] : '') + '</span>'; }).join('');
      }
    });
  }

  function init() {
    stages();
    prices();
    charts();
    registeredUsers();
    Biz.renderQr();
    Biz.renderStamps();
    tabs();
    reveal();
    // Page scripts register toolbar extras while loading, so build it last.
    if (document.readyState === 'complete') devbar();
    else window.addEventListener('load', devbar);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
