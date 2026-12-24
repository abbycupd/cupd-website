/* Treats members (Owners, contract §11.5). Counts only: Cupd. never gives
   a café a list of its customers. A customer's name is only shown at the
   counter during a live scan. Everywhere else a card is a 6-character
   reference, like K7Q2MX, that the scanner and the ledger also show, so
   staff can look a card up when a customer asks about it. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  App.page({
    id: 'customers', title: 'Treats members', perm: 'activity.view_all', treats: true,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.treatsSummary(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var BAND = { '0-24': 'Just started', '25-49': 'A quarter of the way', '50-74': 'Halfway', '75-99': 'Nearly there', '100': 'Reward ready' };
        var bands = (r.progress_bands || []).map(function (x) { return { label: BAND[x.band] || x.band, count: x.cards || 0 }; });
        var total = bands.reduce(function (a, x) { return a + x.count; }, 0) || 1;
        if (!r.members_total) {
          el.innerHTML = U.empty('No members yet',
            'Customers in the Treats pilot join ' + U.esc(b.name) + '’s card from your café page. Their first stamp makes them a member, and the totals start here.',
            '<p class="empty-a"><a class="btn" href="/business/scan/">Open the scanner</a> <a class="btn btn-ghost" href="/business/app/programme/">Check your Treats card</a></p>') +
            '<p class="note">Cupd. shows you totals and card references, never a list of customers’ names or contact details.</p>';
          return;
        }
        el.innerHTML =
          '<section class="blk"><div class="blk-head"><h2>Last 28 days</h2><p>' + U.esc(b.name) + '</p></div><div class="kpis">' +
            kpi('Members', U.num(r.members_total), U.num(r.new_members) + ' joined in the last 28 days') +
            kpi('Active', U.num(r.active_members), 'collected a stamp in the last 28 days') +
            kpi('Rewards ready', U.num(r.rewards_ready), 'cards with enough stamps to redeem') +
            kpi('Redeemed', U.num(r.redemptions), U.num(r.stamps_issued) + ' stamps given') +
          '</div></section>' +
          '<section class="blk two"><div>' +
            U.hbars({ title: 'Where members are on the card', sub: 'Share of all members', rows: bands.map(function (x) { return { label: x.label, value: x.count, text: Math.round(100 * x.count / total) + '%' }; }) }) +
          '</div><div><div class="blk-head"><h2>Look up a card</h2></div>' +
            '<form id="cu-form" class="cu-look" novalidate><div class="fld"><label for="cu-ref">Card reference</label><input type="text" id="cu-ref" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7Q2MX"><span class="hint">Shown on the scanner and in Stamps &amp; rewards. Customers can read it from their Treats Card.</span><span class="err" id="cu-err" role="alert"></span></div>' +
            '<button class="btn" type="submit">Look up</button></form></div></section>' +
          '<p class="note">To protect customers’ privacy, Cupd. shows you totals and card references, never a list of names or contact details. Each card only shows activity at ' + U.esc(b.name) + '.</p>';

        var input = U.$('#cu-ref');
        input.addEventListener('input', function () { input.value = input.value.toUpperCase().replace(/[^0-9A-Z]/g, ''); });
        U.$('#cu-form').addEventListener('submit', function (e) {
          e.preventDefault();
          var ref = input.value.trim(), err = U.$('#cu-err');
          err.textContent = '';
          S.customerHistory(b.id, ref).then(function (h) {
            if (!h.ok) { err.textContent = h.code === 'not_found' ? 'No card with that reference here.' : S.message(h.code); return; }
            U.dialog({
              title: 'Card ' + U.ref(h.card_ref), drawer: true,
              html: '<dl class="facts"><dt>Stamps now</dt><dd>' + U.num(h.card.balance) + '</dd><dt>All-time stamps</dt><dd>' + U.num(h.card.lifetime_stamps) + '</dd><dt>Rewards redeemed</dt><dd>' + U.num(h.card.lifetime_redemptions) + '</dd><dt>Joined</dt><dd>' + U.esc(U.date(h.card.joined)) + '</dd></dl>' +
                '<h3 class="h3">Recent activity</h3><ul class="feed">' + h.entries.slice(0, 20).map(function (x) {
                  return '<li><span>' + U.esc(U.entryText(x)) + (x.reversed ? ' <span class="muted">(reversed)</span>' : '') + '</span><span class="muted">' + U.esc(U.when(x.created_at)) + ' · @' + U.esc(x.staff_username || 'cupd') + '</span></li>';
                }).join('') + '</ul>',
            });
          });
        });
      });
    },
  });
  function kpi(k, v, d) { return '<div class="kpi"><span>' + U.esc(k) + '</span><b>' + U.esc(v) + '</b><small>' + U.esc(d) + '</small></div>'; }
})();
