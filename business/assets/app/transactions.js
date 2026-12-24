/* Transactions: the loyalty ledger. Entries are never edited or deleted;
   a mistake is corrected by a reversal with a reason, which is itself an
   entry. Baristas see only what they recorded in the last 12 hours and can
   undo their own entries within 15 minutes. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var TYPES = [['', 'all'], ['stamp', 'stamps'], ['redeem', 'rewards'], ['reversal', 'reversals']];
  var PERIODS = [['1', 'today'], ['7', '7 days'], ['30', '30 days']];

  App.page({
    id: 'transactions', title: 'Stamps & rewards', perm: 'activity.view_own', treats: true,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business, me = ctx.me.user.id;
      var full = ctx.can('activity.view_all'), auditOk = ctx.can('audit.view');
      var reportsOk = ctx.can('loyalty.reverse_any');
      var TABS = [['ledger', 'ledger']].concat(reportsOk ? [['reports', 'customer reports']] : [], auditOk ? [['audit', 'audit log']] : []);
      var st = { type: '', period: full ? '7' : '1', card_ref: '', cursor: null, rows: [] };
      var tab = 'ledger';
      el.innerHTML =
        (TABS.length > 1 ? '<div class="chips" role="tablist" aria-label="view">' + TABS.map(function (t, i) { return '<button type="button" class="chip" role="tab" data-tab="' + t[0] + '" aria-pressed="' + (i === 0) + '" aria-selected="' + (i === 0) + '">' + t[1] + (t[0] === 'reports' ? ' <span id="tx-rep-n"></span>' : '') + '</button>'; }).join('') + '</div>' :
          (full ? '' : '<p class="dev-note">Your stamps and rewards from the last 12 hours. You can undo your own entry within 15 minutes, for example a stamp added by mistake.</p>')) +
        '<div id="tx-ledger" class="blk">' +
        '<div class="toolbar">' + (full ? '<label class="sr" for="tx-q">card reference</label><input class="search" id="tx-q" type="search" maxlength="7" autocomplete="off" spellcheck="false" placeholder="card reference, e.g. K7Q2MX" aria-describedby="tx-q-hint"><span class="hint" id="tx-q-hint" role="status"></span>' : '') +
        '<div class="chips" role="group" aria-label="type">' + TYPES.map(function (x) { return '<button type="button" class="chip" data-type="' + x[0] + '" aria-pressed="' + (x[0] === '') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        (full ? '<div class="chips" role="group" aria-label="period">' + PERIODS.map(function (x) { return '<button type="button" class="chip" data-per="' + x[0] + '" aria-pressed="' + (x[0] === st.period) + '">' + x[1] + '</button>'; }).join('') + '</div>' : '') +
        '</div><p class="muted" id="tx-count" aria-live="polite"></p>' +
        '<div class="tbl-wrap"><table class="tbl tbl-stack"><caption class="sr">loyalty ledger</caption><thead><tr><th>#</th><th>when</th><th>card</th><th>entry</th><th class="num">balance</th><th>by</th><th>where</th><th><span class="sr">actions</span></th></tr></thead><tbody id="tx-rows"></tbody></table></div>' +
        '<div class="toolbar" id="tx-more"></div></div>' +
        (reportsOk ? '<div id="tx-reports" class="blk" hidden></div>' : '') +
        (auditOk ? '<div id="tx-audit" class="blk" hidden></div>' : '');

      U.$$('[data-type]', el).forEach(function (c) { c.addEventListener('click', function () { press('[data-type]', c); st.type = c.getAttribute('data-type'); reload(); }); });
      U.$$('[data-per]', el).forEach(function (c) { c.addEventListener('click', function () { press('[data-per]', c); st.period = c.getAttribute('data-per'); reload(); }); });
      var q = U.$('#tx-q'), tm;
      /* contract v2.5.0: the ledger filters by card reference only, six
         letters or digits (a leading # is fine). Anything else is not sent. */
      if (q) q.addEventListener('input', function () {
        clearTimeout(tm);
        tm = setTimeout(function () {
          var v = q.value.trim(), ref = S.cardRef(v), hint = U.$('#tx-q-hint');
          if (v && !ref) { hint.textContent = 'A card reference is 6 letters or numbers.'; return; }
          hint.textContent = '';
          if (ref === st.card_ref) return;
          st.card_ref = ref || ''; reload();
        }, 220);
      });
      U.$$('[data-tab]', el).forEach(function (c) {
        c.addEventListener('click', function () {
          tab = c.getAttribute('data-tab');
          U.$$('[data-tab]', el).forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); x.setAttribute('aria-selected', String(x === c)); });
          U.$('#tx-ledger').hidden = tab !== 'ledger';
          if (U.$('#tx-audit')) U.$('#tx-audit').hidden = tab !== 'audit';
          if (U.$('#tx-reports')) U.$('#tx-reports').hidden = tab !== 'reports';
          if (tab === 'audit') loadAudit();
          if (tab === 'reports') loadReports();
        });
      });
      ctx.poll(function () { if (tab === 'ledger' && st.cursor == null && !document.querySelector('dialog[open]')) reload(true); }, 10000);
      if (reportsOk) countReports();
      if (/[?&]tab=reports\b/.test(location.search) && reportsOk) { var rt = U.$('[data-tab="reports"]', el); if (rt) rt.click(); }
      return reload();

      function press(sel, c) { U.$$(sel, el).forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); }); }
      function filters() {
        var f = { location_id: ctx.locationId, card_ref: st.card_ref || null, cursor: st.cursor, limit: 40 };
        if (st.type) f.types = [st.type];
        if (full) { var d = new Date(); d.setHours(0, 0, 0, 0); f.from = d.getTime() - (+st.period - 1) * 86400000; }
        return f;
      }
      function reload(quiet) { st.cursor = null; st.rows = []; return load(quiet); }
      function load(quiet) {
        /* Staff without activity.view_all read their own entries (t-11);
           a backend without that function falls back to the ledger. */
        var get = full ? S.ledger(b.id, filters()) : S.myRecentActivity(b.id, 50).then(function (r) { return !r.ok && r.code === 'not_available' ? S.ledger(b.id, filters()) : r; });
        return get.then(function (r) {
          var body = U.$('#tx-rows'); if (!body) return;
          if (!r.ok) { if (!quiet) body.innerHTML = '<tr><td colspan="8" class="tbl-empty">' + U.esc(S.message(r.code)) + '</td></tr>'; return; }
          st.rows = st.rows.concat(r.entries);
          U.$('#tx-count').textContent = r.total == null ? '' : U.plural(r.total, 'entry', 'entries');
          body.innerHTML = st.rows.length ? st.rows.map(row).join('') : '<tr><td colspan="8" class="tbl-empty">' + (full ? 'Nothing in this period.' : 'Nothing yet this shift. Entries appear here as you scan.') + '</td></tr>';
          U.$$('[data-rev]', body).forEach(function (x) { x.addEventListener('click', function () { reverse(+x.getAttribute('data-rev')); }); });
          var more = U.$('#tx-more');
          more.innerHTML = r.next_cursor != null ? '<button type="button" class="btn btn-ghost btn-small">show more</button>' : '';
          var mb = U.$('button', more);
          if (mb) mb.addEventListener('click', function () { st.cursor = r.next_cursor; load(); });
        });
      }
      function canReverse(e) {
        if (typeof e.can_reverse === 'boolean') return e.can_reverse;   // the backend decides when it says
        if (e.type === 'reversal' || e.reversed) return false;
        var age = Date.now() - new Date(e.created_at).getTime();
        if (ctx.can('loyalty.reverse_any')) return age < 30 * 86400000;
        return ctx.can('loyalty.reverse_own') && e.staff && e.staff.id === me && age < 15 * 60000;
      }
      function row(e) {
        var what = e.type === 'reversal' ? 'reversed #' + e.reverses_entry_id + (e.reason ? ' · “' + e.reason + '”' : '') : U.entryText(e);
        return '<tr class="' + (e.reversed ? 'is-reversed' : '') + '"><td data-l="#" class="muted">' + e.id + '</td><td data-l="">' + U.esc(U.when(e.created_at)) + '</td>' +
          '<td class="pri wide"><span class="ref">' + U.esc(U.ref(e.card_ref)) + '</span></td>' +
          '<td class="wide"><span class="type type-' + e.type + '">' + U.esc(e.type === 'redeem' ? 'reward' : e.type) + '</span> ' + U.esc(what) + (e.source === 'wallet_pass' ? ' <span class="muted">· Treats Card' + (e.via === 'approval' ? ', approved on phone' : '') + '</span>' : '') + (e.reversed ? ' <span class="muted">(reversed)</span>' : '') + '</td>' +
          '<td class="num" data-l="balance">' + (e.balance_after == null ? '—' : e.balance_after) + '</td>' +
          '<td data-l="by">' + (e.staff ? '@' + U.esc(e.staff.username) : '—') + '</td><td data-l="at">' + U.esc(e.location.name) + '</td>' +
          '<td>' + (canReverse(e) ? '<button type="button" class="link-btn" data-rev="' + e.id + '">' + (ctx.can('loyalty.reverse_any') ? 'reverse' : 'undo') + '</button>' : '') + '</td></tr>';
      }
      function reverse(id, given, after) {
        var e = given || st.rows.filter(function (x) { return x.id === id; })[0]; if (!e) return;
        var key = S.newKey();
        U.dialog({
          title: 'reverse entry #' + id,
          html: '<p>Card ' + U.esc(U.ref(e.card_ref)) + ': ' + U.esc(U.entryText(e)) + ', ' + U.esc(U.when(e.created_at)) + '.</p>' +
            '<p class="muted">' + (e.type === 'stamp' ? 'This takes ' + U.plural(e.stamp_delta, 'stamp') + ' back off their card.' : e.stamp_delta == null ? 'This puts the stamps back on their card.' : 'This puts ' + U.plural(-e.stamp_delta, 'stamp') + ' back on their card.') + ' The original entry stays in the ledger, marked reversed.</p>' +
            '<div class="fld"><label for="rv-why">reason</label><input type="text" id="rv-why" maxlength="200" placeholder="e.g. stamped twice by mistake" autocomplete="off"><span class="err" id="rv-err" role="alert"></span></div>',
          buttons: [{ label: 'cancel', value: '', ghost: true }, { label: 'reverse entry', value: 'go', danger: true, validate: true }],
          onOpen: function (d) { setTimeout(function () { U.$('#rv-why', d).focus(); }, 30); },
          validate: function (d) { var ok = U.$('#rv-why', d).value.trim().length >= 3; U.$('#rv-err', d).textContent = ok ? '' : 'Add a short reason (at least 3 characters).'; return ok; },
          read: function (d) { return U.$('#rv-why', d).value.trim(); },
        }).then(function (res) {
          if (res.value !== 'go') return;
          (function attempt() {
            S.reverse(id, res.data, key).then(function (r) {
              if (r.ok) { U.toast('Entry #' + id + ' reversed. Balance now ' + r.balance + '.'); reload(); if (after) after(); return; }
              if (r.code === 'network' || r.code === 'server_error') {
                U.dialog({ title: 'not reversed yet', html: '<p>' + U.esc(S.message(r.code)) + '</p>', buttons: [{ label: 'cancel', value: '', ghost: true }, { label: 'try again', value: 'retry' }] })
                  .then(function (v) { if (v === 'retry') attempt(); });
                return;
              }
              U.toast(S.message(r.code)); reload();
            });
          })();
        });
      }
      function hideReports() { var t = U.$('[data-tab="reports"]'); if (t) t.hidden = true; }
      function countReports() {
        S.redemptionReports(b.id, 'open').then(function (r) { if (!r.ok && r.code === 'not_available') return hideReports(); var n = U.$('#tx-rep-n'); if (n) n.textContent = r.ok && r.reports.length ? '(' + r.reports.length + ')' : ''; });
      }
      function loadReports() {
        var box = U.$('#tx-reports');
        box.innerHTML = '<p class="loading">Loading…</p>';
        S.redemptionReports(b.id, 'open').then(function (r) {
          if (!r.ok && r.code === 'not_available') { hideReports(); box.innerHTML = ''; return; }
          if (!r.ok) return U.error(box, r);
          var n = U.$('#tx-rep-n'); if (n) n.textContent = r.reports.length ? '(' + r.reports.length + ')' : '';
          box.innerHTML = '<div class="blk-head"><h2>customer reports</h2><p>When a customer taps “not me?” on a reward redeemed from their Treats Card. Customers can’t reverse anything themselves: check it, and reverse the redemption here if it was a mistake.</p></div>' +
            '<div class="tbl-wrap"><table class="tbl tbl-stack"><thead><tr><th>reported</th><th>card</th><th>reward</th><th>redeemed</th><th>their note</th><th><span class="sr">actions</span></th></tr></thead><tbody>' +
            (r.reports.length ? r.reports.map(function (x) {
              return '<tr><td data-l="">' + U.esc(U.when(x.reported_at)) + '</td><td class="pri"><span class="ref">' + U.esc(U.ref(x.card_ref)) + '</span></td><td data-l="reward">' + U.esc(x.reward_name) + ' <span class="muted">#' + x.entry_id + '</span></td>' +
                '<td data-l="redeemed">' + U.esc(U.when(x.redeemed_at)) + (x.location_name ? ' · ' + U.esc(x.location_name) : '') + (x.staff_username ? ' · ' + U.esc(x.staff_username) : '') + '</td>' +
                '<td class="wide">' + (x.note ? '“' + U.esc(x.note) + '”' : '<span class="muted">no note</span>') + '</td>' +
                '<td>' + (x.reversed ? '<span class="muted">reversed</span>' : '<button type="button" class="link-btn" data-rrev="' + x.entry_id + '" data-name="' + U.esc(x.card_ref) + '" data-reward="' + U.esc(x.reward_name) + '" data-at="' + U.esc(x.redeemed_at) + '">reverse redemption</button>') + '</td></tr>';
            }).join('') : '<tr><td colspan="6" class="tbl-empty">No open reports.</td></tr>') + '</tbody></table></div>';
          U.$$('[data-rrev]', box).forEach(function (x) {
            x.addEventListener('click', function () {
              var id = +x.getAttribute('data-rrev');
              reverse(id, { id: id, type: 'redeem', reward_name: x.getAttribute('data-reward'), card_ref: x.getAttribute('data-name'), created_at: x.getAttribute('data-at'), stamp_delta: null }, loadReports);
            });
          });
        });
      }
      function loadAudit() {
        var box = U.$('#tx-audit');
        box.innerHTML = '<p class="loading">Loading…</p>';
        S.auditEntries(b.id).then(function (r) {
          if (!r.ok) return U.error(box, r);
          box.innerHTML = '<div class="blk-head"><h2>audit log</h2><p>Changes to the programme, team, billing and reversals. Kept for your records.</p></div>' +
            '<div class="tbl-wrap"><table class="tbl tbl-stack"><thead><tr><th>when</th><th>who</th><th>what</th></tr></thead><tbody>' +
            (r.entries.length ? r.entries.map(function (a) {
              return '<tr><td data-l="">' + U.esc(U.when(a.created_at)) + '</td><td data-l="by">' + U.esc(a.actor) + '</td><td class="wide">' + U.esc(a.detail) + '</td></tr>';
            }).join('') : '<tr><td colspan="3" class="tbl-empty">Nothing yet.</td></tr>') + '</tbody></table></div>';
        });
      }
    },
  });
})();
