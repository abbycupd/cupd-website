/* ==========================================================================
   Cupd. Business: dashboard shell
   --------------------------------------------------------------------------
   Sign-in check, role-aware navigation (rail on laptops, tab bar on
   phones), café switcher, and small shared helpers.
   Pages register with CupdBizApp.page({...}); all data comes from
   CupdBizService.
   ========================================================================== */
(function () {
  'use strict';

  var S = window.CupdBizService;
  var BIZ_KEY = 'cupd-biz-business';
  /* One café per membership (contract §4). Café pages need profile.edit
     (Owner, Editor); the Treats group needs loyalty permissions and a café
     that has had Treats; Billing is billing.view (Owner). */
  var DASH = 'profile.edit';
  var NAV = [
    { id: 'overview', label: 'Overview', href: '/business/app/', perm: DASH, group: 'Café' },
    { id: 'profile', label: 'Café profile', href: '/business/app/profile/', perm: 'profile.edit', group: 'Café' },
    { id: 'insights', label: 'Insights', href: '/business/app/insights/', perm: 'insights.view', group: 'Café' },
    { id: 'staff', label: 'Team', href: '/business/app/staff/', perm: 'team.manage', group: 'Café' },
    { id: 'onboarding', label: 'Set-up checklist', href: '/business/app/onboarding/', perm: 'profile.edit', group: 'Café' },
    { id: 'programme', label: 'Treats card', href: '/business/app/programme/', perm: 'loyalty.configure', group: 'Treats', treats: true },
    { id: 'customers', label: 'Members', href: '/business/app/customers/', perm: 'activity.view_all', group: 'Treats', treats: true },
    { id: 'transactions', label: 'Stamps & rewards', href: '/business/app/transactions/', perm: 'activity.view_own', group: 'Treats', treats: true },
    { id: 'analytics', label: 'Treats analytics', href: '/business/app/analytics/', perm: 'activity.view_all', group: 'Treats', treats: true },
    { id: 'billing', label: 'Billing', href: '/business/app/billing/', perm: 'billing.view', group: 'Account' },
    { id: 'cafes', label: 'My cafés', href: '/business/app/cafes/', perm: null, group: 'Account' },
  ];
  var STAFF_PAGES = ['loyalty.scan', 'activity.view_own'];
  /* Pages that only make sense with Cupd. Treats. While the server's
     business_loyalty feature is off (the café-only launch) they're hidden
     from the navigation and, if opened directly, explain that Treats is
     coming later, without calling any Treats or billing function. */
  var TREATS_ONLY = ['programme', 'customers', 'transactions', 'analytics', 'billing'];
  var ROLE = { owner: 'Owner', editor: 'Editor', barista: 'Treats Staff' };
  /* Tab bar glyphs: simple 24px line icons (inline SVG, no inline styles). */
  function ico(d) { return '<svg viewBox="0 0 24 24" width="22" height="22" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  var ICON = {
    overview: ico('<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>'),
    profile: ico('<path d="M4 9.5 5.5 5h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20"/>'),
    scan: ico('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M4 12h16"/>'),
    insights: ico('<path d="M5 19V11M10 19V5M15 19v-6M20 19V9"/>'),
    transactions: ico('<circle cx="12" cy="12" r="7.5"/><path d="M12 8v4l2.5 2"/>'),
    more: ico('<path d="M4 7h16M4 12h16M4 17h16"/>'),
  };


  /* ------------------------------------------------------------- helpers */
  var U = {};
  U.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  U.$ = function (sel, root) { return (root || document).querySelector(sel); };
  U.$$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  U.num = function (n) { return n == null ? '—' : Number(n).toLocaleString('en-GB'); };
  /* Prices come from the server with their currency (contract §11): never assume pounds. */
  U.money = function (p, cur) {
    if (p === 0) return 'free';
    try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur || 'GBP', minimumFractionDigits: p % 100 === 0 ? 0 : 2 }).format(p / 100); }
    catch (e) { return (p / 100).toFixed(2) + ' ' + (cur || ''); }
  };
  U.treatsPrice = function () { var t = ((window.CUPD_BUSINESS || {}).pricing || {}).plans; t = t && t.treats; return U.money2(t ? t.amount : 1999, t && t.currency); };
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
  /* a card reference as people see it: #K7M2Q9 (contract v2.5.1 §11.5) */
  U.ref = function (r) { return r ? '#' + String(r).replace(/^#/, '') : ''; };
  U.entryText = function (e) {
    if (e.type === 'stamp') return '+' + e.stamp_delta + (e.stamp_delta === 1 ? ' stamp' : ' stamps');
    if (e.type === 'redeem') return 'redeemed ' + (e.reward_name || 'reward').toLowerCase();
    return 'reversed #' + e.reverses_entry_id;
  };

  U.planName = function (c) { return { free: 'Café profile (free)', treats: 'Cupd. Treats' }[c] || c; };
  U.role = function (r) { return ROLE[r] || r; };
  U.money2 = function (p, cur) {
    try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur || 'GBP' }).format(p / 100); } catch (e) { return (p / 100).toFixed(2) + ' ' + (cur || ''); }
  };
  U.statusPill = function (s) {
    var m = { active: ['on', ''], past_due: ['payment problem', ' status-bad'], honour: ['ended · redeem only', ' status-warn'], paused: ['ended', ' status-off'], none: ['off', ' status-off'] }[s] || [s, ''];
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
  /* Errors say what happened and offer a retry that only reloads the page's data. */
  U.error = function (el, r, retry) {
    el.innerHTML = '<div class="error-box" role="alert"><p><strong>That didn’t load.</strong> ' + U.esc(S.message(r.code)) + '</p>' +
      '<p><button type="button" class="btn btn-small btn-ghost" data-retry>Try again</button></p></div>';
    var b = U.$('[data-retry]', el);
    if (b) b.addEventListener('click', function () { (retry || ctx.render)(); });
  };
  /* An empty state: what this is, why it's empty, and the one thing to do. */
  U.empty = function (title, text, action) {
    return '<div class="empty"><p class="empty-t">' + U.esc(title) + '</p>' + (text ? '<p>' + text + '</p>' : '') + (action || '') + '</div>';
  };
  /* Placeholder rows while a page's data loads (announced once as "Loading"). */
  U.skeleton = function () {
    return '<div class="skel" role="status" aria-label="Loading"><span class="skel-h"></span><span></span><span></span><span class="skel-s"></span><span class="skel-b"></span></div>';
  };

  /* --------------------------------------------------------------- shell */
  var ctx = { S: S, U: U, me: null, business: null, locationId: null, polls: [] };
  var def = null;

  var SIGNOUT_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4"/><path d="M6 12h10"/></svg>';
  function start() {
    if (S.protectPage) S.protectPage();
    if (S.mode === 'unavailable') { document.body.innerHTML = '<main class="lg"><p>Cupd. Business isn’t open yet.</p></main>'; return; }
    S.ready().then(function () { return S.session(); }).then(function (s) {
      if (!s.ok || !s.user) { location.replace(window.CupdNext ? window.CupdNext.loginUrl(location.pathname + location.search) : '/business/login/'); return; }
      return Promise.all([S.me(), S.features()]).then(function (x) {
        var me = x[0], f = x[1];
        ctx.treatsOn = !!(f && f.ok && f.business_loyalty === true);
        if (!me.ok) { chrome(null); var c = U.$('#ap-content'); U.error(c, me); return; }
        ctx.me = me;
        var withDash = me.businesses.filter(function (b) { return b.permissions.indexOf(DASH) !== -1; });
        if (!me.businesses.length || def.id === 'cafes') {
          if (!me.businesses.length && def.id !== 'cafes') { location.replace('/business/app/cafes/'); return; }
          ctx.business = me.businesses[0] || null; if (ctx.business) ctx.locationId = ctx.business.location_id; chrome(ctx.business); return render();
        }
        var staffPage = STAFF_PAGES.indexOf(def.perm) !== -1;
        // Treats Staff only: the scanner and their own recent stamps
        if (!withDash.length && !staffPage) {
          if (!ctx.treatsOn) { chrome(null); U.$('#ap-content').innerHTML = '<div class="empty">Your role doesn’t include the café dashboard. An owner of the café can change your role.</div>'; return; }
          location.replace('/business/scan/'); return;
        }
        var pool = staffPage ? me.businesses : withDash;
        var saved = localStorage.getItem(BIZ_KEY);
        ctx.business = pool.filter(function (b) { return b.id === saved; })[0] || pool[0];
        // Treats off: its pages say so before any role check (owners have no loyalty permissions yet).
        if (!ctx.treatsOn && TREATS_ONLY.indexOf(def.id) !== -1) { ctx.locationId = ctx.business.location_id; chrome(ctx.business); return treatsLater(); }
        if (def.perm && ctx.business.permissions.indexOf(def.perm) === -1) {
          var alt = pool.filter(function (b) { return b.permissions.indexOf(def.perm) !== -1; })[0];
          if (!alt && def.id === 'billing' && ctx.business.role === 'owner') { chrome(ctx.business); U.$('#ap-content').innerHTML = '<div class="empty">Billing isn’t open for ' + U.esc(ctx.business.name) + ' yet. During the private pilot there’s nothing to pay, and your café profile is free.</div>'; return; }
          if (!alt && def.id === 'billing') { chrome(ctx.business); U.$('#ap-content').innerHTML = U.empty('Billing is for owners', 'Only the café’s Owner can start or manage Cupd. Treats for ' + U.esc(ctx.business.name) + '. Your café profile and team stay free either way.', '<p class="empty-a"><a class="btn btn-small btn-ghost" href="/business/app/">Back to your café</a></p>'); return; }
          if (!alt) { chrome(ctx.business); U.$('#ap-content').innerHTML = '<div class="empty">Your role at ' + U.esc(ctx.business.name) + ' doesn’t include ' + U.esc(def.title) + '. An owner of the café can change your role.</div>'; return; }
          ctx.business = alt;
        }
        ctx.locationId = ctx.business.location_id;
        chrome(ctx.business);
        if (def.treats && treatsState() === 'none') return treatsLocked();
        render();
      });
    });
  }

  /* Treats pages stay readable after Treats ends (history is kept), but a
     café that has never had Treats sees what it is instead. */
  function treatsState() { return ctx.business && ctx.business.treats ? ctx.business.treats.state : 'none'; }
  ctx.treatsState = treatsState;
  /* Café-only launch: no price, no checkout, no Treats calls. */
  function treatsLater() {
    U.$('#ap-content').innerHTML = '<section class="lock"><p class="lock-k">Cupd. Treats</p><h2>Treats is coming later.</h2>' +
      '<p>Your café profile and team are free, and that’s everything you need for now. We’ll let you know when Treats, the digital stamp card for your regulars, is ready.</p>' +
      '<p class="lock-actions"><a class="btn" href="/business/app/">Back to your café</a></p></section>';
  }
  function treatsLocked() {
    var owner = can('billing.manage');
    U.$('#ap-content').innerHTML = '<section class="lock"><p class="lock-k">Cupd. Treats · optional</p><h2>Treats isn’t on for ' + U.esc(ctx.business.name) + ' yet.</h2>' +
      '<p>Treats is a digital stamp card for your regulars, now in a private pilot. Your staff scan customers’ codes in the browser on any phone or tablet. It’s ' + U.esc(U.treatsPrice()) + ' a month for this café, and your café profile stays free either way.</p>' +
      '<p class="lock-actions">' + (owner ? '<a class="btn" href="/business/app/billing/">Start Treats</a>' : '<span class="muted">An owner of the café can start Treats.</span>') +
      '<a class="btn btn-ghost" href="/cafes/demo/#treats">See how it works</a></p></section>';
  }

  function can(perm) { return !!ctx.business && ctx.business.permissions.indexOf(perm) !== -1; }
  ctx.can = can;

  function chrome(b) {
    var navItems = NAV.filter(function (n) {
      if (!ctx.treatsOn && TREATS_ONLY.indexOf(n.id) !== -1) return false;
      return n.perm === null || (b && b.permissions.indexOf(n.perm) !== -1);
    });
    var st = b && b.treats ? b.treats.state : 'none';
    var anyTreats = st === 'active' || st === 'past_due' || st === 'honour';
    var dash = b && b.permissions.indexOf(DASH) !== -1;
    var cafes = ctx.me ? ctx.me.businesses.filter(function (x) { return STAFF_PAGES.indexOf(def.perm) !== -1 || x.permissions.indexOf(DASH) !== -1; }) : [];
    var bizPick = cafes.length > 1 && def.id !== 'cafes'
      ? '<label class="sr" for="ap-biz">café</label><select class="ap-pick" id="ap-biz">' + cafes.map(function (x) { return '<option value="' + U.esc(x.id) + '"' + (x.id === b.id ? ' selected' : '') + '>' + U.esc(x.name) + ' · ' + U.esc(U.role(x.role)) + '</option>'; }).join('') + '</select>'
      : (b && def.id !== 'cafes' ? '<span class="ap-bizname">' + U.esc(b.name) + '</span>' : '');
    var locPick = '';
    var treatsTag = { none: 'off', honour: 'ending', paused: 'ended' }[st];
    var tabs = [
      { id: 'overview', label: 'Overview', href: '/business/app/', show: dash },
      { id: 'profile', label: 'Profile', href: '/business/app/profile/', show: can('profile.edit') },
      { id: 'scan', label: 'Scan', href: '/business/scan/', show: anyTreats && can('loyalty.scan'), scan: true },
      { id: 'insights', label: 'Insights', href: '/business/app/insights/', show: can('insights.view') && !(anyTreats && can('loyalty.scan')) },
      { id: 'transactions', label: 'Stamps', href: '/business/app/transactions/', show: st !== 'none' && !can('profile.edit') },
      { id: 'more', label: 'More', show: true, more: true },
    ].filter(function (t) { return t.show; });
    var html =
      '<div class="ap">' +
      '<aside class="ap-rail" aria-label="Cupd. Business">' +
        '<a class="ap-brand" href="/business/app/">Cupd.<span>Business</span></a>' +
        (anyTreats && b.permissions.indexOf('loyalty.scan') !== -1 ? '<a class="ap-rail-scan" href="/business/scan/">Open the Treats scanner <span aria-hidden="true">→</span></a>' : '') +
        '<nav aria-label="Dashboard">' + ['Café', 'Treats', 'Account'].map(function (g) {
          var items = navItems.filter(function (n) { return n.group === g; });
          if (!items.length) return '';
          return '<p class="ap-group">' + g + (g === 'Treats' && treatsTag ? ' <span class="ap-off">' + treatsTag + '</span>' : '') + '</p>' +
            items.map(function (n) { return '<a href="' + n.href + '"' + (n.id === def.id ? ' aria-current="page"' : '') + '>' + U.esc(n.label) + '</a>'; }).join('');
        }).join('') + '</nav>' +
        (b && b.permissions.indexOf('billing.view') !== -1 && ctx.treatsOn ? '<a class="ap-rail-bill" href="/business/app/billing/"><span>Treats billing</span>' + U.statusPill(st) + '</a>' : '') +
        '<div class="ap-rail-foot"><span>' + U.esc(ctx.me ? ctx.me.user.name : '') + '</span><span class="muted">' + U.esc(b ? U.role(b.role) : '') + '</span><a href="/cafes/">Cupd. for cafés</a><button type="button" class="btn btn-small btn-ghost ap-signout" data-signout>' + SIGNOUT_ICON + '<span>Sign out</span></button></div>' +
      '</aside>' +
      '<div class="ap-main">' +
        (S.demo ? '<div class="ap-demo" role="note"><span><b>Demo</b> · fictional café and sample data · nothing leaves this tab</span><span class="ap-demo-r">View as ' +
          [['owner', 'Owner'], ['editor', 'Editor'], ['staff', 'Treats Staff']].map(function (r) { var cur = b && U.role(b.role) === r[1]; return '<a href="' + (r[0] === 'staff' ? '/business/scan/' : '/business/app/') + '?demo=1&amp;as=' + r[0] + '"' + (cur ? ' aria-current="true"' : '') + '>' + r[1] + '</a>'; }).join(' · ') +
          ' <button type="button" data-exit-demo>Exit demo</button></span></div>' : '') +
        '<header class="ap-top"><div><div class="ap-top-row"><a class="ap-brand" href="/business/app/">Cupd.<span>Business</span></a>' + (S.mode === 'fixtures' ? '<span class="ap-dev" title="Fictional data in this browser. Nothing here is real.">private preview · fictional data</span>' : '') + '</div>' +
        '<h1 class="ap-title" id="ap-h1">' + U.esc(def.title) + '</h1></div>' +
        '<div class="ap-pickers">' + bizPick + locPick + '</div></header>' +
        '<main class="ap-content" id="ap-content" tabindex="-1">' + U.skeleton() + '</main>' +
      '</div>' +
      '<nav class="ap-tabs" aria-label="dashboard sections">' + tabs.map(function (t) {
        if (t.more) return '<button type="button" class="ap-tab" data-more aria-haspopup="dialog"><b aria-hidden="true">' + ICON.more + '</b>More</button>';
        return '<a class="ap-tab' + (t.scan ? ' ap-tab-scan' : '') + '" href="' + t.href + '"' + (t.id === def.id ? ' aria-current="page"' : '') + '><b aria-hidden="true">' + (ICON[t.id] || ICON.more) + '</b>' + t.label + '</a>';
      }).join('') + '</nav>' +
      '</div>';
    document.body.innerHTML = html;
    document.title = def.title + ' · Cupd. Business';
    U.$$('[data-signout]').forEach(function (x) { x.addEventListener('click', signOut); });
    U.$$('[data-exit-demo]').forEach(function (x) { x.addEventListener('click', function () { S.exitDemo(); }); });
    var bp = U.$('#ap-biz'); if (bp) bp.addEventListener('change', function () { localStorage.setItem(BIZ_KEY, bp.value); location.reload(); });
    var more = U.$('[data-more]'); if (more) more.addEventListener('click', function () { openMore(navItems); });
  }

  /* Phones: everything else, grouped like the rail, as a bottom sheet. */
  function openMore(items) {
    var opener = document.activeElement;
    var wrap = document.createElement('div');
    wrap.className = 'ap-more'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'ap-more-t');
    var groups = ['Café', 'Treats', 'Account'].map(function (g) {
      var xs = items.filter(function (n) { return n.group === g; });
      return xs.length ? '<p class="ap-group">' + g + '</p>' + xs.map(function (n) { return '<a href="' + n.href + '"' + (n.id === def.id ? ' aria-current="page"' : '') + '>' + U.esc(n.label) + '</a>'; }).join('') : '';
    }).join('');
    wrap.innerHTML = '<div class="ap-more-panel"><div class="ap-more-head"><h2 id="ap-more-t">Menu</h2><button type="button" data-close aria-label="Close menu">Close</button></div>' + groups +
      '<div class="ap-more-foot"><p class="ap-more-who">Signed in as <b>' + U.esc(ctx.me ? ctx.me.user.name : '') + '</b>' + (ctx.business ? ' · ' + U.esc(U.role(ctx.business.role)) : '') + '</p>' +
      '<button type="button" class="btn btn-ghost ap-signout" data-signout>' + SIGNOUT_ICON + '<span>Sign out</span></button><a href="/cafes/">Cupd. for cafés</a></div></div>';
    document.body.appendChild(wrap);
    document.body.classList.add('ap-locked');
    function close() {
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      document.body.classList.remove('ap-locked'); document.removeEventListener('keydown', key);
      if (opener && opener.focus) opener.focus();
    }
    function key(e) {
      if (e.key === 'Escape') return close();
      if (e.key !== 'Tab') return;
      var f = U.$$('a, button', wrap), first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    document.addEventListener('keydown', key);
    wrap.addEventListener('click', function (e) { if (e.target === wrap || e.target.hasAttribute('data-close')) close(); });
    U.$('[data-signout]', wrap).addEventListener('click', signOut);
    (U.$('[aria-current="page"]', wrap) || U.$('a', wrap)).focus();
  }

  function signOut(e) { var b = e && e.currentTarget; if (b) { b.disabled = true; b.setAttribute('aria-busy', 'true'); b.textContent = 'Signing out…'; } S.signOutAndLeave(); }

  function render() {
    ctx.polls.forEach(clearInterval); ctx.polls = [];
    var el = U.$('#ap-content');
    el.innerHTML = U.skeleton();
    el.setAttribute('aria-busy', 'true');
    Promise.resolve(def.render(ctx, el)).then(function () { el.removeAttribute('aria-busy'); U.paint(el); },
      function (e) { el.removeAttribute('aria-busy'); U.error(el, { code: 'unknown' }); if (window.console) console.error(e); });
  }
  ctx.render = render;
  /* Refresh a page while it's open, so stamps from a phone show on a laptop. */
  ctx.poll = function (fn, ms) { ctx.polls.push(setInterval(function () { if (!document.hidden) fn(); }, ms || 8000)); };

  /* The set-up checklist, worked out from saved state so it can't drift
     (profile fields, media, team). Shared by Overview and the checklist. */
  var STEPS = [
    { id: 'description', t: 'Write a short description', d: 'One or two lines under your name: what someone should know in five seconds.', href: '/business/app/profile/#story' },
    { id: 'cover', t: 'Add a cover photo', d: 'The first thing people see. Bright, wide shots of the counter or the room work best.', href: '/business/app/profile/#photos' },
    { id: 'story', t: 'Tell your story', d: 'Who you are, where your coffee comes from, what makes a visit worth it.', href: '/business/app/profile/#story' },
    { id: 'hours', t: 'Add your opening hours', d: 'Breaks and late closing are fine. Add a note for holidays.', href: '/business/app/profile/#hours' },
    { id: 'menu', t: 'Add your menu', d: 'A photo of the menu board or a PDF. No need to type out prices.', href: '/business/app/profile/#menu' },
    { id: 'details', t: 'Dietary options and amenities', d: 'Oat milk, decaf, gluten-free food, Wi-Fi, dog friendly: what people ask about.', href: '/business/app/profile/#details' },
    { id: 'links', t: 'Add your links', d: 'Website, Instagram and the other places people can find you.', href: '/business/app/profile/#links' },
    { id: 'team', t: 'Invite your team', d: 'Editors help with the profile. Treats Staff use the scanner. Team access is free.', href: '/business/app/staff/', owner: true },
    { id: 'preview', t: 'Preview your profile', d: 'See it exactly as customers will in the Cupd. app.', href: '/business/app/profile/#preview' },
  ];
  function checklist(c) {
    var b = c.business, owner = b.permissions.indexOf('team.manage') !== -1;
    return Promise.all([S.profileGet(b.cafe_id), owner ? S.teamList(b.id) : Promise.resolve(null)]).then(function (r) {
      if (!r[0].ok) return r[0];
      var f = r[0].fields, media = r[0].media, team = r[1] && r[1].ok ? r[1] : null;
      var has = function (k) { return media.some(function (m) { return m.kind === k || (k === 'menu' && (m.kind === 'menu_image' || m.kind === 'menu_pdf')); }); };
      var seen = false; try { seen = !!localStorage.getItem('cupd-preview-seen:' + b.cafe_id); } catch (e) {}
      var done = {
        description: !!f.description, cover: has('cover'), story: !!f.story, hours: !!f.opening_hours, menu: has('menu'),
        details: !!(f.dietary_options || f.amenities), links: !!(f.website_url || f.socials || f.contact_email || f.contact_phone),
        team: !!team && (team.members.length > 1 || team.invitations.length > 0), preview: seen,
      };
      return { ok: true, profile: r[0], items: STEPS.filter(function (s) { return !s.owner || owner; }).map(function (s) {
        var d = s.id === 'team' && !c.treatsOn ? 'Editors help with the profile, and you can add another Owner. Team access is free.' : s.d;
        return { id: s.id, t: s.t, d: d, href: s.href, done: done[s.id] };
      }) };
    });
  }

  window.CupdBizApp = {
    checklist: checklist,
    U: U,
    page: function (d) { def = d; if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); },
  };
})();
