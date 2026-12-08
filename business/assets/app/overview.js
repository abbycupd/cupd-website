/* Overview: the six numbers that matter, the last four weeks, what just happened. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;

  App.page({
    id: 'overview', title: 'overview', perm: 'dashboard',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business, loc = ctx.locationId;
      var to = Date.now(), from = to - 27 * 86400000;
      from = new Date(from).setHours(0, 0, 0, 0);
      return Promise.all([
        S.stats(b.id, { location_id: loc, from: from, to: to }),
        S.recentActivity(b.id, 8),
        ctx.can('programme') ? S.programme(b.id) : Promise.resolve(null),
      ]).then(function (r) {
        var st = r[0], act = r[1], pg = r[2];
        if (!st.ok) return U.error(el, st);
        var t = st.totals;
        var where = loc ? (b.locations.filter(function (l) { return l.id === loc; })[0] || {}).name : (b.locations.length > 1 ? 'all locations' : b.locations[0].name);
        var h = '';
        if (!pg || !pg.ok || !pg.programme) {
          if (ctx.can('programme.edit')) h += '<div class="banner"><p><strong>Set up your loyalty programme.</strong> Choose the stamps and the reward, and you’re ready to scan.</p><a class="btn" href="/business/app/programme/">set up programme</a></div>';
        }
        if (b.subscription_status === 'past_due' && ctx.can('subscription')) h += '<div class="banner"><p><strong>Payment failed.</strong> Loyalty keeps working for a few days. Update your card to avoid interruption.</p><a class="btn" href="/business/app/subscription/">fix payment</a></div>';
        if (b.locations.every(function (l) { return !l.entitled; }) && ctx.can('subscription')) h += '<div class="banner"><p><strong>Loyalty isn’t active.</strong> Start a plan to scan Cupd. codes at your café.</p><a class="btn" href="/business/app/subscription/">see plans</a></div>';

        h += '<section class="blk" aria-labelledby="k-h"><div class="blk-head"><h2 id="k-h">last 28 days</h2><p>' + U.esc(where) + ' · recorded loyalty visits, not total footfall</p></div>' +
          '<div class="kpis kpis-6">' +
          kpi(t.members_total, 'loyalty members', 'all time') +
          kpi(t.new_members, 'new members', 'joined in 28 days') +
          kpi(t.stamps_issued, 'stamps issued', U.plural(t.stamp_visits, 'stamped visit')) +
          kpi(t.redemptions, 'rewards redeemed', t.reward_conversion_pct == null ? '' : t.reward_conversion_pct + '% of earned rewards') +
          kpi(t.outstanding_rewards, 'rewards waiting', 'cards with a reward ready now') +
          kpi(t.returning_customers, 'returning customers', 'stamped on 2+ days') +
          '</div></section>';

        h += '<div class="split"><section class="blk">' +
          U.chart({ title: 'stamps issued, by day', sub: 'Net of reversals. Hover a bar for the day.', valueHead: 'stamps',
            series: st.daily.map(function (d) { return { label: U.short(d.date), value: d.stamps, tip: U.short(d.date) + ': ' + U.plural(d.stamps, 'stamp') + ', ' + U.plural(d.redemptions, 'reward') }; }) }) +
          '</section>';
        h += '<section class="blk" aria-labelledby="a-h"><div class="blk-head"><h2 id="a-h">recent activity</h2><p><a href="/business/app/transactions/">all transactions →</a></p></div><ul class="feed" id="ov-feed">' + feed(act) + '</ul></section></div>';

        h += '<div class="split split-even">';
        if (pg && pg.ok && pg.programme) {
          var p = pg.programme;
          h += '<section class="blk" aria-labelledby="p-h"><div class="blk-head"><h2 id="p-h">programme</h2><p><a href="/business/app/programme/">' + (pg.can_edit ? 'edit' : 'view') + ' →</a></p></div><dl class="facts">' +
            '<dt>name</dt><dd>' + U.esc(p.name) + '</dd>' +
            '<dt>status</dt><dd><span class="status' + (p.status === 'active' ? '' : ' status-off') + '">' + U.esc(p.status) + '</span></dd>' +
            '<dt>card</dt><dd>' + p.stamps_required + ' stamps</dd>' +
            '<dt>rewards</dt><dd>' + pg.rewards.map(function (x) { return U.esc(x.name) + ' (' + x.stamps_cost + ')'; }).join(', ') + '</dd>' +
            '<dt>locations</dt><dd>' + pg.locations.map(function (l) { return U.esc(l.name) + (l.entitled ? '' : ' <span class="muted">(not active)</span>'); }).join(', ') + '</dd></dl></section>';
        }
        var plan = b.plan_code ? U.esc(U.planName(b.plan_code)) : b.access_until ? 'Founding pilot access until ' + U.esc(U.date(b.access_until)) : '—';
        h += '<section class="blk" aria-labelledby="s-h"><div class="blk-head"><h2 id="s-h">plan</h2>' + (ctx.can('subscription') ? '<p><a href="/business/app/subscription/">subscription →</a></p>' : '') + '</div><dl class="facts">' +
          (ctx.can('subscription') ? '<dt>plan</dt><dd>' + plan + '</dd>' +
          (b.subscription_status ? '<dt>status</dt><dd>' + U.statusPill(b.subscription_status) + '</dd>' : '') : '') +
          '<dt>covered</dt><dd>' + U.plural(b.locations.filter(function (l) { return l.entitled; }).length, 'location') + ' of ' + b.locations.length + '</dd></dl>' +
          '<p class="note">Scan from any phone: open the scanner and add it to your home screen. No App Store app needed for your team.</p></section></div>';
        el.innerHTML = h;
        ctx.poll(function () {
          S.recentActivity(b.id, 8).then(function (a) { var f = U.$('#ov-feed'); if (f && a.ok) f.innerHTML = feed(a); });
        }, 8000);
      });
    },
  });

  function kpi(v, k, d) { return '<div class="kpi"><span class="kpi-v">' + U.num(v) + '</span><span class="kpi-k">' + U.esc(k) + '</span>' + (d ? '<span class="kpi-d">' + U.esc(d) + '</span>' : '') + '</div>'; }
  function feed(a) {
    if (!a || !a.ok) return '<li class="tbl-empty">Couldn’t load activity.</li>';
    if (!a.entries.length) return '<li class="tbl-empty">No stamps yet. They’ll appear here as soon as your team scans.</li>';
    return a.entries.map(function (e) {
      return '<li><span class="type type-' + e.type + '">' + U.esc(e.type === 'stamp' ? '+' + e.stamp_delta : e.type === 'redeem' ? 'reward' : 'reversal') + '</span>' +
        '<span class="what">' + U.esc(e.customer.display_name) + (e.type === 'redeem' ? ' · ' + U.esc(e.reward_name) : '') + (e.reversed ? ' <span class="muted">(reversed)</span>' : '') + '</span>' +
        '<span class="when">' + U.esc(U.when(e.created_at)) + '</span><span class="sub">' + U.esc((e.staff ? e.staff.name : '—') + ' · ' + e.location.name) + '</span></li>';
    }).join('');
  }
})();
