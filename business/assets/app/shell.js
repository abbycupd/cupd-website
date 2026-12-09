/* ==========================================================================
   Cupd. Business: dashboard shell
   --------------------------------------------------------------------------
   Sign-in check, role-aware navigation (rail on laptops, tab bar on
   phones), business and location pickers, and small shared helpers.
   Pages register with CupdBizApp.page({...}); all data comes from
   CupdBizService.
   ========================================================================== */
(function () {
  'use strict';

  var S = window.CupdBizService;
  var BIZ_KEY = 'cupd-biz-business';
  /* Café management is free; the Treats group needs a Treats subscription
     for at least one location; Account is owner-only billing plus your cafés. */
  var NAV = [
    { id: 'overview', label: 'Overview', href: '/business/app/', perm: 'dashboard', group: 'Café' },
    { id: 'profile', label: 'Café profile', href: '/business/app/profile/', perm: 'profile', group: 'Café' },
    { id: 'insights', label: 'Insights', href: '/business/app/insights/', perm: 'insights', group: 'Café' },
    { id: 'staff', label: 'Team', href: '/business/app/staff/', perm: 'staff', group: 'Café' },
    { id: 'onboarding', label: 'Set-up checklist', href: '/business/app/onboarding/', perm: 'profile', group: 'Café' },
    { id: 'programme', label: 'Rewards', href: '/business/app/programme/', perm: 'programme', group: 'Treats', treats: true },
    { id: 'customers', label: 'Members', href: '/business/app/customers/', perm: 'customers', group: 'Treats', treats: true },
    { id: 'transactions', label: 'Stamps & rewards', href: '/business/app/transactions/', perm: 'scan', group: 'Treats', treats: true },
    { id: 'analytics', label: 'Loyalty analytics', href: '/business/app/analytics/', perm: 'analytics', group: 'Treats', treats: true },
    { id: 'billing', label: 'Billing', href: '/business/app/billing/', perm: 'subscription', group: 'Account' },
    { id: 'cafes', label: 'My cafés', href: '/business/app/cafes/', perm: null, group: 'Account' },
  ];
  var ROLE = { owner: 'Owner', manager: 'Editor', barista: 'Treats Staff' };


  /* ------------------------------------------------------------- helpers */
  var U = {};
  U.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  U.num = function (n) { return n == null ? '—' : Number(n).toLocaleString('en-GB'); };
  U.money = function (p) { if (p === 0) return 'free'; return '£' + (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2)); };
  U.date = function (iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); };
  U.short = function (iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  U.time = function (iso) { return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
  U.when = function (iso) {
    var d = new Date(iso), s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    var today = new Date(); today.setHours(0, 0, 0, 0);
    if (d >= today) return 'today ' + U.time(iso);
    if (d >= new Date(today.getTime() - 86400000)) return 'yesterday ' + U.time(iso);
    return U.short(iso) + ' ' + U.time(iso);
  };
  U.plural = function (n, one, many) { return U.num(n) + ' ' + (n === 1 ? one : (many || one + 's')); };
  U.entryText = function (e) {
    if (e.type === 'stamp') return '+' + e.stamp_delta + (e.stamp_delta === 1 ? ' stamp' : ' stamps');
    if (e.type === 'redeem') return 'redeemed ' + (e.reward_name || 'reward').toLowerCase();
    return 'reversed #' + e.reverses_entry_id;
  };

  U.planName = function (c) { return { free: 'Café profile (free)', treats: 'Cupd. Treats' }[c] || c; };
  U.role = function (r) { return ROLE[r] || r; };
  U.money2 = function (p) { return '£' + (p / 100).toFixed(2); };
  U.statusPill = function (s) {
    var m = { trialing: ['trial', ''], active: ['active', ''], past_due: ['payment failed', ' status-bad'], canceled: ['ended', ' status-off'], none: ['off', ' status-off'] }[s] || [s, ''];
    return '<span class="status' + m[1] + '">' + U.esc(m[0]) + '</span>';
  };

  U.toast = function (msg) {
    var t = document.createElement('div');
    t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 3200);
  };

  /* A dialog that resolves with the button value ('' when dismissed). */
  U.dialog = function (o) {
    return new Promise(function (resolve) {
      var d = document.createElement('dialog');
      d.className = 'dlg' + (o.drawer ? ' drawer' : '');
      d.setAttribute('aria-labelledby', 'dlg-t');
      d.innerHTML = '<form method="dialog"><div class="dlg-body"><h2 id="dlg-t">' + U.esc(o.title) + '</h2>' + (o.html || '') + '</div>' +
        '<div class="dlg-actions">' + (o.buttons || [{ label: 'close', value: '', ghost: true }]).map(function (b) {
          return '<button class="btn' + (b.ghost ? ' btn-ghost' : '') + (b.danger ? ' btn-danger' : '') + '" value="' + U.esc(b.value) + '"' + (b.validate ? ' data-validate' : '') + '>' + U.esc(b.label) + '</button>';
        }).join('') + '</div></form>';
      document.body.appendChild(d);
      if (o.onOpen) o.onOpen(d);
      d.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-validate]');
        if (b && o.validate && !o.validate(d)) e.preventDefault();
      });
      d.addEventListener('close', function () {
        var v = d.returnValue, data = o.read ? o.read(d) : null;
        d.remove();
        resolve(o.read ? { value: v, data: data } : v);
      });
      d.showModal();
    });
  };

  /* Bars from a series: [{label, value, tip}]. Single ink series, one axis.
     Chart is aria-hidden; the same numbers are in a table behind a toggle. */
  U.chart = function (o) {
    var max = Math.max.apply(null, o.series.map(function (x) { return x.value; }).concat([1]));
    var n = o.series.length;
    var bars = o.series.map(function (x, i) {
      var pct = Math.round((x.value / max) * 100);
      return '<span class="bar' + (i < 3 ? ' edge-l' : '') + (i > n - 4 ? ' edge-r' : '') + '"><i data-h="' + pct + '"></i><span class="tip">' + U.esc(x.tip || (x.label + ': ' + U.num(x.value))) + '</span></span>';
    }).join('');
    var every = Math.max(1, Math.ceil(n / 7));
    var axis = o.series.filter(function (x, i) { return i % every === 0; }).map(function (x) { return '<span>' + U.esc(x.label) + '</span>'; }).join('');
    var id = 'tbl-' + Math.random().toString(36).slice(2, 8);
    var html = '<figure class="chart" aria-labelledby="' + id + '-t"><h3 id="' + id + '-t">' + U.esc(o.title) + '</h3>' + (o.sub ? '<p class="chart-sub">' + U.esc(o.sub) + '</p>' : '') +
      '<div class="bars" aria-hidden="true">' + bars + '</div><div class="bars-x" aria-hidden="true">' + axis + '</div>' +
      '<button type="button" class="toggle-table" aria-expanded="false" aria-controls="' + id + '">view as table</button>' +
      '<div class="tbl-wrap" id="' + id + '" hidden><table class="tbl"><caption class="sr">' + U.esc(o.title) + '</caption><thead><tr><th>' + U.esc(o.labelHead || 'date') + '</th><th class="num">' + U.esc(o.valueHead || 'count') + '</th></tr></thead><tbody>' +
      o.series.map(function (x) { return '<tr><td>' + U.esc(x.label) + '</td><td class="num">' + U.num(x.value) + '</td></tr>'; }).join('') + '</tbody></table></div></figure>';
    return html;
  };
  U.hbars = function (o) {
    var max = Math.max.apply(null, o.rows.map(function (x) { return x.value; }).concat([1]));
    return '<figure class="chart"><h3>' + U.esc(o.title) + '</h3>' + (o.sub ? '<p class="chart-sub">' + U.esc(o.sub) + '</p>' : '') +
      '<div class="hbars">' + o.rows.map(function (x) {
        return '<div class="hbar"><span>' + U.esc(x.label) + '</span><span class="hbar-track" aria-hidden="true"><i data-w="' + Math.round(x.value / max * 100) + '"></i></span><b>' + U.esc(x.text || U.num(x.value)) + '</b></div>';
      }).join('') + '</div></figure>';
  };
  /* Sizes are set through the CSSOM (no inline style attributes, CSP-safe). */
  U.paint = function (root) {
    U.$$('[data-h]', root).forEach(function (i) { i.style.height = Math.max(0.5, +i.getAttribute('data-h')) + '%'; });
    U.$$('[data-w]', root).forEach(function (i) { i.style.width = i.getAttribute('data-w') + '%'; });
    U.$$('.toggle-table', root).forEach(function (b) {
      if (b._wired) return; b._wired = true;
      b.addEventListener('click', function () {
        var t = document.getElementById(b.getAttribute('aria-controls'));
        var open = t.hidden; t.hidden = !open;
        b.setAttribute('aria-expanded', String(open)); b.textContent = open ? 'hide table' : 'view as table';
      });
    });
  };
  U.busy = function (btn, on) { if (!btn) return; btn.disabled = on; if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy'); };
  U.error = function (el, r) { el.innerHTML = '<div class="error-box" role="alert">' + U.esc(S.message(r.code)) + '</div>'; };

  /* --------------------------------------------------------------- shell */
  var ctx = { S: S, U: U, me: null, business: null, locationId: null, polls: [] };
  var def = null;

  function start() {
    if (S.mode === 'unavailable') { document.body.innerHTML = '<main class="lg"><p>Cupd. Business isn’t open yet.</p></main>'; return; }
    S.ready().then(function () { return S.session(); }).then(function (s) {
      if (!s.ok || !s.user) { location.replace('/business/login/?next=' + encodeURIComponent(location.pathname + location.search)); return; }
      return S.me().then(function (me) {
        if (!me.ok) { chrome(null); var c = U.$('#ap-content'); U.error(c, me); return; }
        ctx.me = me;
        var withDash = me.businesses.filter(function (b) { return b.permissions.indexOf('dashboard') !== -1; });
        if (!me.businesses.length || def.id === 'cafes') {
          if (!me.businesses.length && def.id !== 'cafes') { location.replace('/business/app/cafes/'); return; }
          ctx.business = me.businesses[0] || null; chrome(ctx.business); return render();
        }
        // baristas: the scanner and their own recent stamps only
        if (!withDash.length && def.perm !== 'scan') { location.replace('/business/scan/'); return; }
        var pool = def.perm === 'scan' ? me.businesses : withDash;
        var saved = localStorage.getItem(BIZ_KEY);
        ctx.business = pool.filter(function (b) { return b.id === saved; })[0] || pool[0];
        if (def.perm && ctx.business.permissions.indexOf(def.perm) === -1) {
          var alt = pool.filter(function (b) { return b.permissions.indexOf(def.perm) !== -1; })[0];
          if (!alt) { chrome(ctx.business); U.$('#ap-content').innerHTML = '<div class="empty">Your role doesn’t include ' + U.esc(def.title) + '. Ask the owner if you need it.</div>'; return; }
          ctx.business = alt;
        }
        ctx.locationId = localStorage.getItem('cupd-biz-loc:' + ctx.business.id) || null;
        if (ctx.locationId && !ctx.business.locations.some(function (l) { return l.id === ctx.locationId; })) ctx.locationId = null;
        if (ctx.business.location_scope) ctx.locationId = ctx.business.location_scope;
        chrome(ctx.business);
        if (def.treats && !ctx.business.locations.some(function (l) { return l.entitled; }) && !hasTreatsHistory()) return treatsLocked();
        render();
      });
    });
  }

  /* Treats pages stay readable after Treats ends (history is kept), but a
     café that has never had Treats sees what it is instead. */
  function hasTreatsHistory() { return ctx.business.locations.some(function (l) { return l.treats_status && l.treats_status !== 'none'; }); }
  function treatsLocked() {
    var owner = can('subscription');
    U.$('#ap-content').innerHTML = '<section class="lock"><p class="lock-k">Cupd. Treats · optional</p><h2>Treats isn’t on for ' + U.esc(ctx.business.name) + ' yet.</h2>' +
      '<p>Treats is a digital stamp card for your regulars, in the Cupd. app. Your staff scan customers’ codes from any phone or tablet. It costs £19.99 per location a month, and your café page stays free either way.</p>' +
      '<p class="lock-actions">' + (owner ? '<a class="btn" href="/business/app/billing/">Start Treats</a>' : '<span class="muted">Ask the Owner if you’d like to use Treats.</span>') +
      '<a class="btn btn-ghost" href="/cafes/demo/#treats">See how it works</a></p></section>';
  }

  function can(perm) { return !!ctx.business && ctx.business.permissions.indexOf(perm) !== -1; }
  ctx.can = can;

  function chrome(b) {
    var navItems = NAV.filter(function (n) { return n.perm === null || (b && b.permissions.indexOf(n.perm) !== -1); });
    var anyTreats = b && b.locations.some(function (l) { return l.entitled; });
    var dash = b && b.permissions.indexOf('dashboard') !== -1;
    var multi = ctx.me ? ctx.me.businesses.filter(function (x) { return x.permissions.indexOf('dashboard') !== -1; }) : [];
    var bizPick = multi.length > 1 ? '<label class="sr" for="ap-biz">business</label><select class="ap-pick" id="ap-biz">' + multi.map(function (x) { return '<option value="' + U.esc(x.id) + '"' + (x.id === b.id ? ' selected' : '') + '>' + U.esc(x.name) + '</option>'; }).join('') + '</select>' : (b ? '<span class="ap-bizname">' + U.esc(b.name) + '</span>' : '');
    var locPick = '';
    if (b && def.locationPicker !== false && b.locations.length > 1 && !b.location_scope) {
      locPick = '<label class="sr" for="ap-loc">location</label><select class="ap-pick" id="ap-loc"><option value="">all locations</option>' + b.locations.map(function (l) { return '<option value="' + U.esc(l.id) + '"' + (l.id === ctx.locationId ? ' selected' : '') + '>' + U.esc(l.name) + '</option>'; }).join('') + '</select>';
    } else if (b && b.location_scope) {
      locPick = '<span class="muted">' + U.esc((b.locations[0] || {}).name || '') + ' only</span>';
    }
    var tabs = [
      { id: 'overview', label: 'Overview', href: '/business/app/', show: dash },
      { id: 'profile', label: 'Profile', href: '/business/app/profile/', show: can('profile') },
      { id: 'scan', label: 'Scan', href: '/business/scan/', show: !!anyTreats && can('scan'), scan: true },
      { id: 'insights', label: 'Insights', href: '/business/app/insights/', show: can('insights') && !anyTreats },
      { id: 'transactions', label: 'Stamps', href: '/business/app/transactions/', show: !!anyTreats && !can('profile') },
      { id: 'more', label: 'More', show: true, more: true },
    ].filter(function (t) { return t.show; });
    var html =
      '<div class="ap">' +
      '<aside class="ap-rail" aria-label="Cupd. Business">' +
        '<a class="ap-brand" href="/business/app/">Cupd.<span>Business</span></a>' +
        (anyTreats && b.permissions.indexOf('scan') !== -1 ? '<a class="ap-rail-scan" href="/business/scan/">Open the Treats scanner <span aria-hidden="true">→</span></a>' : '') +
        '<nav aria-label="Dashboard">' + ['Café', 'Treats', 'Account'].map(function (g) {
          var items = navItems.filter(function (n) { return n.group === g; });
          if (!items.length) return '';
          return '<p class="ap-group">' + g + (g === 'Treats' && !anyTreats ? ' <span class="ap-off">off</span>' : '') + '</p>' +
            items.map(function (n) { return '<a href="' + n.href + '"' + (n.id === def.id ? ' aria-current="page"' : '') + '>' + U.esc(n.label) + '</a>'; }).join('');
        }).join('') + '</nav>' +
        '<div class="ap-rail-foot"><span>' + U.esc(ctx.me ? ctx.me.user.name : '') + '</span><span class="muted">' + U.esc(b ? U.role(b.role) : '') + '</span><a href="/cafes/">Cupd. for cafés</a><button type="button" data-signout>Sign out</button></div>' +
      '</aside>' +
      '<div class="ap-main">' +
        (S.demo ? '<div class="ap-demo" role="note"><span><b>Demo</b> · fictional café and sample data · nothing leaves this tab</span><span class="ap-demo-r">View as ' +
          [['owner', 'Owner'], ['editor', 'Editor'], ['staff', 'Treats Staff']].map(function (r) { var cur = b && U.role(b.role) === r[1]; return '<a href="' + (r[0] === 'staff' ? '/business/scan/' : '/business/app/') + '?demo=1&amp;as=' + r[0] + '"' + (cur ? ' aria-current="true"' : '') + '>' + r[1] + '</a>'; }).join(' · ') +
          ' <button type="button" data-exit-demo>Exit demo</button></span></div>' : '') +
        '<header class="ap-top"><div><div class="ap-top-row"><a class="ap-brand" href="/business/app/">Cupd.<span>Business</span></a>' + (S.mode === 'fixtures' ? '<span class="ap-dev" title="Fictional data in this browser. Nothing here is real.">private preview · fictional data</span>' : '') + '</div>' +
        '<h1 class="ap-title" id="ap-h1">' + U.esc(def.title) + '</h1></div>' +
        '<div class="ap-pickers">' + bizPick + locPick + '</div></header>' +
        '<main class="ap-content" id="ap-content" tabindex="-1"><p class="loading">loading…</p></main>' +
      '</div>' +
      '<nav class="ap-tabs" aria-label="dashboard sections">' + tabs.map(function (t) {
        if (t.more) return '<button type="button" class="ap-tab" data-more aria-haspopup="dialog"><b aria-hidden="true">⋯</b>More</button>';
        return '<a class="ap-tab' + (t.scan ? ' ap-tab-scan' : '') + '" href="' + t.href + '"' + (t.id === def.id ? ' aria-current="page"' : '') + '><b aria-hidden="true">' + (t.scan ? '⌖' : '•') + '</b>' + t.label + '</a>';
      }).join('') + '</nav>' +
      '</div>';
    document.body.innerHTML = html;
    document.title = def.title + ' · Cupd. Business';
    U.$$('[data-signout]').forEach(function (x) { x.addEventListener('click', signOut); });
    U.$$('[data-exit-demo]').forEach(function (x) { x.addEventListener('click', function () { S.exitDemo(); }); });
    var bp = U.$('#ap-biz'); if (bp) bp.addEventListener('change', function () { localStorage.setItem(BIZ_KEY, bp.value); location.reload(); });
    var lp = U.$('#ap-loc'); if (lp) lp.addEventListener('change', function () {
      ctx.locationId = lp.value || null;
      if (ctx.locationId) localStorage.setItem('cupd-biz-loc:' + ctx.business.id, ctx.locationId); else localStorage.removeItem('cupd-biz-loc:' + ctx.business.id);
      render();
    });
    var more = U.$('[data-more]'); if (more) more.addEventListener('click', function () { openMore(navItems); });
  }

  function openMore(items) {
    var wrap = document.createElement('div');
    wrap.className = 'ap-more'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'more');
    wrap.innerHTML = '<div class="ap-more-panel">' + items.map(function (n) { return '<a href="' + n.href + '">' + U.esc(n.label) + '</a>'; }).join('') +
      '<a href="/cafes/">Cupd. for cafés</a><button type="button" data-signout>Sign out</button><button type="button" data-close>Close</button></div>';
    document.body.appendChild(wrap);
    wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.hasAttribute('data-close')) wrap.remove(); });
    U.$('[data-signout]', wrap).addEventListener('click', signOut);
    U.$('a', wrap).focus();
  }

  function signOut() { S.signOut().then(function () { location.replace(S.demo ? '/cafes/demo/' : '/business/login/?signed-out=1'); }); }

  function render() {
    ctx.polls.forEach(clearInterval); ctx.polls = [];
    var el = U.$('#ap-content');
    el.innerHTML = '<p class="loading">loading…</p>';
    Promise.resolve(def.render(ctx, el)).then(function () { U.paint(el); });
  }
  ctx.render = render;
  /* Refresh a page while it's open, so stamps from a phone show on a laptop. */
  ctx.poll = function (fn, ms) { ctx.polls.push(setInterval(function () { if (!document.hidden) fn(); }, ms || 8000)); };

  window.CupdBizApp = {
    U: U,
    page: function (d) { def = d; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); },
  };
})();
