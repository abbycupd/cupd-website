/* Café insights (free, contract §9a): what people log at your café on
   Cupd. Totals and averages only, from public accounts. Any count from
   1 to 4 comes back empty from the server so nobody can be singled out. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var RANGES = [['28', 'Last 28 days', 27], ['90', 'Last 90 days', 89], ['365', 'Last 12 months', 364]];

  App.page({
    id: 'insights', title: 'Insights', perm: 'insights.view',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      var pick = RANGES.filter(function (x) { return x[0] === (sessionStorage.getItem('cupd-ins-range') || '28'); })[0] || RANGES[0];
      var to = new Date(), from = new Date(to.getTime() - pick[2] * 86400000);
      return S.cafeInsights(b.cafe_id, from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var min = r.suppression_threshold || 5;
        var few = 'fewer than ' + min;
        var n = function (v) { return v == null ? few : U.num(v); };
        var change = r.cupds != null && r.cupds_previous_period ? Math.round((r.cupds - r.cupds_previous_period) / r.cupds_previous_period * 100) : null;
        var rated = r.rating && r.rating.count != null;
        el.innerHTML =
          '<div class="ins-top"><p class="muted">' + U.esc(b.name) + ' · ' + U.esc(U.date(r.from)) + ' to ' + U.esc(U.date(r.to)) + '</p>' +
            '<label class="ins-range"><span class="sr">Period</span><select class="ap-pick" id="ins-r">' + RANGES.map(function (x) { return '<option value="' + x[0] + '"' + (x === pick ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label></div>' +
          '<section class="blk"><div class="blk-head"><h2>' + U.esc(pick[1]) + '</h2><p>From coffees people logged at your café in the Cupd. app.</p></div>' +
          '<div class="kpis">' +
            '<div class="kpi"><span>Cupds logged</span><b>' + n(r.cupds) + '</b><small>' + (change == null ? '&nbsp;' : (change >= 0 ? '+' : '') + change + '% on the period before') + '</small></div>' +
            '<div class="kpi"><span>People</span><b>' + n(r.people) + '</b><small>' + U.esc(n(r.first_time_people)) + ' logged here for the first time</small></div>' +
            '<div class="kpi"><span>Average rating</span><b>' + (rated ? r.rating.average.toFixed(1) + '<i class="ins-of">/10</i>' : '—') + '</b><small>' + (rated ? 'from ' + U.num(r.rating.count) + ' ratings' : 'Not enough ratings yet') + '</small></div>' +
            '<div class="kpi"><span>Want to try</span><b>' + n(r.want_to_try_saves) + '</b><small>people saved your café</small></div>' +
          '</div></section>' +
          '<section class="blk two">' +
            U.chart({ title: 'Cupds per week', sub: 'Last 12 weeks', labelHead: 'week starting', valueHead: 'cupds',
              series: r.weekly.map(function (w) { return { label: U.short(w.week_start), value: w.cupds || 0, tip: 'Week of ' + U.short(w.week_start) + ': ' + (w.cupds == null ? few : w.cupds) + ' cupds' }; }) }) +
            (r.top_drinks.length ? U.hbars({ title: 'Most logged drinks', sub: 'Drinks logged at least ' + min + ' times', rows: r.top_drinks.map(function (d) { return { label: d.drink, value: d.cupds }; }) })
              : '<figure class="chart"><h3>Most logged drinks</h3><p class="muted">No drink has been logged ' + min + ' times yet.</p></figure>') +
          '</section>' +
          (rated ? '<section class="blk"><div class="blk-head"><h2>Ratings</h2><p>Ratings belong to the people who posted them. You can’t edit or remove them, but you can report a post that breaks the community guidelines.</p></div>' +
            U.hbars({ title: 'How people rated their coffee, out of 10', rows: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(function (s) { var v = r.rating.by_score[s]; return { label: s + '/10', value: v || 0, text: v == null ? few : U.num(v) }; }) }) +
          '</section>' : '') +
          '<p class="note">' + (S.mode === 'supabase' ? '' : 'Sample figures for a fictional café. ') + 'Insights count cupds logged in the app by public accounts, not everyone who visits. Counts under ' + min + ' are hidden to protect people’s privacy.</p>';
        U.$('#ins-r').addEventListener('change', function () { sessionStorage.setItem('cupd-ins-range', this.value); ctx.render(); });
      });
    },
  });
})();
