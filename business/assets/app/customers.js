/* Customers: members of this café's programme, their card here and nothing
   else. Balances at other cafés are never returned by the backend. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var FILTERS = [['', 'everyone'], ['reward_ready', 'reward ready'], ['new', 'joined in 30 days'], ['lapsed', 'not seen in 30 days']];

  App.page({
    id: 'customers', title: 'Treats members', perm: 'customers', treats: true,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      var state = { search: '', filter: '', cursor: null, back: [] };   // cursors are opaque; a stack gives 'previous'
      el.innerHTML =
        '<section class="blk"><div class="blk-head"><h2>members</h2><p>Customers with a ' + U.esc(b.name) + ' card. You see their card here only; what they collect at other cafés stays private.</p></div>' +
        '<div class="toolbar"><label class="sr" for="cu-q">search customers</label><input class="search" id="cu-q" type="search" placeholder="search by name or username" autocomplete="off">' +
        '<div class="chips" role="group" aria-label="filter">' + FILTERS.map(function (f) { return '<button type="button" class="chip" data-f="' + f[0] + '" aria-pressed="' + (f[0] === '' ? 'true' : 'false') + '">' + f[1] + '</button>'; }).join('') + '</div></div>' +
        '<p class="muted" id="cu-count" aria-live="polite"></p>' +
        '<div class="tbl-wrap"><table class="tbl tbl-stack"><caption class="sr">loyalty members</caption><thead><tr><th>customer</th><th class="num">stamps</th><th class="num">visits</th><th>last visit</th><th>joined</th><th><span class="sr">history</span></th></tr></thead><tbody id="cu-rows"><tr><td colspan="6" class="loading">loading…</td></tr></tbody></table></div>' +
        '<div class="toolbar" id="cu-pager"></div></section>' +
        '<p class="note">Customers join from the Cupd. app. Cupd. holds their account; you see a display name, username and their card with you. No emails or phone numbers.</p>';

      var t;
      U.$('#cu-q').addEventListener('input', function () { clearTimeout(t); var v = this.value; t = setTimeout(function () { state.search = v; state.cursor = null; state.back = []; load(); }, 220); });
      U.$$('[data-f]').forEach(function (c) {
        c.addEventListener('click', function () {
          U.$$('[data-f]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
          state.filter = c.getAttribute('data-f'); state.cursor = null; state.back = []; load();
        });
      });
      return load();

      function load() {
        return S.customers(b.id, { search: state.search, filter: state.filter, cursor: state.cursor, limit: 25, location_id: ctx.locationId }).then(function (r) {
          var body = U.$('#cu-rows');
          if (!body) return;
          if (!r.ok) { body.innerHTML = '<tr><td colspan="6" class="tbl-empty">' + U.esc(S.message(r.code)) + '</td></tr>'; return; }
          U.$('#cu-count').textContent = r.total == null ? '' : U.plural(r.total, 'member') + (state.search || state.filter ? ' match' : '');
          body.innerHTML = r.customers.length ? r.customers.map(function (c) {
            return '<tr><td data-l="customer"><strong>' + U.esc(c.display_name) + '</strong> <span class="muted">@' + U.esc(c.username) + '</span>' + (c.reward_ready ? ' <span class="ready">reward ready</span>' : '') + '</td>' +
              '<td class="num" data-l="stamps">' + c.balance + '</td><td class="num" data-l="visits">' + (c.visits == null ? '—' : c.visits) + '</td>' +
              '<td data-l="last visit">' + U.esc(U.when(c.last_visit)) + '</td><td data-l="joined">' + U.esc(U.date(c.joined)) + '</td>' +
              '<td><button type="button" class="link-btn" data-card="' + U.esc(c.card_id) + '">history</button></td></tr>';
          }).join('') : '<tr><td colspan="6" class="tbl-empty">' + (state.search || state.filter ? 'No one matches. Try another search.' : 'No members yet. Customers appear after their first stamp.') + '</td></tr>';
          U.$$('[data-card]', body).forEach(function (btn) { btn.addEventListener('click', function () { history(btn.getAttribute('data-card')); }); });
          var pg = U.$('#cu-pager');
          pg.innerHTML = (state.back.length ? '<button type="button" class="btn btn-ghost btn-small" data-pg="prev">previous</button>' : '') +
            (r.next_cursor != null ? '<button type="button" class="btn btn-ghost btn-small" data-pg="next">next</button>' : '');
          U.$$('[data-pg]', pg).forEach(function (x) {
            x.addEventListener('click', function () {
              if (x.getAttribute('data-pg') === 'next') { state.back.push(state.cursor); state.cursor = r.next_cursor; } else state.cursor = state.back.pop();
              load();
            });
          });
        });
      }

      function history(cardId) {
        S.customerHistory(b.id, cardId).then(function (h) {
          if (!h.ok) return U.toast(S.message(h.code));
          var c = h.card;
          U.dialog({
            title: h.customer.display_name, drawer: true,
            html: '<p class="muted">@' + U.esc(h.customer.username) + ' · member since ' + U.esc(U.date(c.joined)) + '</p>' +
              '<div class="kpis"><div class="kpi"><span class="kpi-v">' + c.balance + '</span><span class="kpi-k">stamps now</span></div>' +
              '<div class="kpi"><span class="kpi-v">' + c.lifetime_stamps + '</span><span class="kpi-k">stamps all time</span></div>' +
              '<div class="kpi"><span class="kpi-v">' + c.lifetime_redemptions + '</span><span class="kpi-k">rewards redeemed</span></div></div>' +
              '<dl class="facts">' + h.rewards.map(function (r) { return '<dt>' + U.esc(r.name) + '</dt><dd>' + (r.available ? '<span class="ready">ready to redeem</span>' : (r.stamps_cost - c.balance) + ' more stamps') + '</dd>'; }).join('') + '</dl>' +
              '<h3>history at ' + U.esc(ctx.business.name) + '</h3><ul class="feed">' + (h.entries.length ? h.entries.map(function (e) {
                return '<li><span class="type type-' + e.type + '">' + U.esc(e.type === 'stamp' ? '+' + e.stamp_delta : e.type === 'redeem' ? 'reward' : 'reversal') + '</span><span class="what">' +
                  U.esc(e.type === 'redeem' ? e.reward_name : e.type === 'reversal' ? 'reversed ' + Math.abs(e.stamp_delta) : U.plural(e.stamp_delta, 'stamp')) + (e.reversed ? ' <span class="muted">(reversed)</span>' : '') +
                  '</span><span class="when">' + U.esc(U.when(e.created_at)) + '</span><span class="sub">' + U.esc(e.staff + ' · ' + e.location) + '</span></li>';
              }).join('') : '<li class="tbl-empty">No entries.</li>') + '</ul>' +
              '<p class="note">Only this café’s card is shown. Cupd. never shares a customer’s cards at other cafés with you.</p>',
          });
        });
      }
    },
  });
})();
