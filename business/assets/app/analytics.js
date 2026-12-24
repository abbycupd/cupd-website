/* Analytics: loyalty activity over a chosen range. Every chart is a single
   ink series on one axis, with the numbers available as a table. These are
   recorded loyalty visits, never total footfall or sales. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var RANGES = [[7, '7 days'], [28, '28 days'], [90, '90 days']];

  App.page({
    id: 'analytics', title: 'Treats analytics', perm: 'activity.view_all', treats: true,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      var days = +(sessionStorage.getItem('cupd-biz-range') || 28);
      if (!RANGES.some(function (r) { return r[0] === days; })) days = 28;
      el.innerHTML = '<div class="toolbar"><div class="chips" role="group" aria-label="date range">' + RANGES.map(function (r) {
        return '<button type="button" class="chip" data-r="' + r[0] + '" aria-pressed="' + (r[0] === days) + '">' + r[1] + '</button>';
      }).join('') + '</div><span class="muted" id="an-where"></span></div><div id="an-body" class="stack"><p class="loading">Loading…</p></div>';
      U.$$('[data-r]', el).forEach(function (c) {
        c.addEventListener('click', function () {
          days = +c.getAttribute('data-r'); sessionStorage.setItem('cupd-biz-range', days);
          U.$$('[data-r]', el).forEach(function (x) { x.setAttribute('aria-pressed', String(x === c)); });
          load();
        });
      });
      return load();

      function load() {
        var to = Date.now(), from = new Date(to - (days - 1) * 86400000).setHours(0, 0, 0, 0);
        var body = U.$('#an-body');
        var where = b.name;
        U.$('#an-where').textContent = where + ' · ' + U.short(new Date(from).toISOString()) + ' to today';
        return S.stats(b.id, { from: from, to: to }).then(function (st) {
          if (!st.ok) return U.error(body, st);
          var t = st.totals;
          var rows = days > 31 ? weekly(st.daily) : st.daily.map(function (d) { return Object.assign({ label: U.short(d.date) }, d); });
          var unit = days > 31 ? 'week of ' : '';
          var retPct = t.unique_customers ? Math.round(100 * t.returning_customers / t.unique_customers) : null;
          var quiet = !t.stamps_issued && !t.redemptions && !t.new_members;
          var h = (quiet ? U.empty('No Treats activity in this period', 'Stamps, new members and rewards show here as your team scans. Try a longer range, or open the scanner to give the first stamp.', '<p class="empty-a"><a class="btn btn-small" href="/business/scan/">Open the scanner</a></p>') : '') +
            '<div class="kpis kpis-6">' +
            kpi(t.new_members, 'new members', 'first stamp in range') +
            kpi(t.unique_customers, 'customers stamped', U.plural(t.stamp_visits, 'stamped visit')) +
            kpi(retPct == null ? null : retPct + '%', 'came back', U.plural(t.returning_customers, 'customer') + ' on 2+ days', true) +
            kpi(t.stamps_issued, 'stamps issued', 'after reversals') +
            kpi(t.redemptions, 'rewards redeemed', t.reward_conversion_pct == null ? '' : t.reward_conversion_pct + '% of earned rewards used', false) +
            kpi(t.reversals, 'reversals', 'mistakes corrected') +
            '</div>';
          h += '<div class="split split-even">' +
            U.chart({ title: 'new members', sub: 'Customers whose first stamp here fell in the period.', valueHead: 'new members', labelHead: days > 31 ? 'week' : 'date',
              series: rows.map(function (d) { return { label: d.label, value: d.new_members, tip: unit + d.label + ': ' + U.plural(d.new_members, 'new member') }; }) }) +
            U.chart({ title: 'stamps issued', sub: 'Net of reversals.', valueHead: 'stamps', labelHead: days > 31 ? 'week' : 'date',
              series: rows.map(function (d) { return { label: d.label, value: d.stamps, tip: unit + d.label + ': ' + U.plural(d.stamps, 'stamp') + ' over ' + U.plural(d.visits, 'visit') }; }) }) +
            '</div><div class="split split-even">' +
            U.chart({ title: 'rewards redeemed', valueHead: 'rewards', labelHead: days > 31 ? 'week' : 'date',
              series: rows.map(function (d) { return { label: d.label, value: d.redemptions, tip: unit + d.label + ': ' + U.plural(d.redemptions, 'reward') }; }) }) +
            U.chart({ title: 'stamped visits by hour', sub: 'When loyalty customers come in, across the period.', valueHead: 'visits', labelHead: 'hour',
              series: st.by_hour.map(function (v, hr) { return { label: String(hr).padStart(2, '0') + ':00', value: v, tip: String(hr).padStart(2, '0') + ':00–' + String(hr).padStart(2, '0') + ':59: ' + U.plural(v, 'visit') }; }).slice(6, 21) }) +
            '</div>';
          if (st.per_staff && st.per_staff.length) {
            h += '<section class="blk"><div class="blk-head"><h2>by team member</h2><p>Owners only. For coaching and spotting mistakes, not targets.</p></div>' +
              U.hbars({ title: 'stamps given', rows: st.per_staff.sort(function (a, c) { return c.stamps - a.stamps; }).map(function (s) {
                return { label: s.staff, value: s.stamps, text: U.num(s.stamps) + (s.reversals ? ' · ' + U.plural(s.reversals, 'reversal') : '') };
              }) }) + '</section>';
          }
          h += '<p class="note">Counts come from the loyalty ledger: stamps, redemptions and reversals your team recorded. They don’t include customers who didn’t scan, so they aren’t footfall or sales. ' +
            (S.mode === 'fixtures' ? 'This is fictional development data.' : '') + '</p>';
          body.innerHTML = h;
          U.paint(body);
        });
      }
    },
  });

  function weekly(daily) {
    var out = [];
    for (var i = 0; i < daily.length; i += 7) {
      var w = daily.slice(i, i + 7);
      out.push(w.reduce(function (a, d) { a.stamps += d.stamps; a.visits += d.visits; a.redemptions += d.redemptions; a.new_members += d.new_members; return a; },
        { label: U.short(w[0].date), stamps: 0, visits: 0, redemptions: 0, new_members: 0 }));
    }
    return out;
  }
  function kpi(v, k, d, raw) { return '<div class="kpi"><span class="kpi-v">' + (raw ? U.esc(v == null ? '—' : v) : U.num(v)) + '</span><span class="kpi-k">' + U.esc(k) + '</span>' + (d ? '<span class="kpi-d">' + U.esc(d) + '</span>' : '') + '</div>'; }
})();
