/* Café insights (free): what people log at your café on Cupd.
   Totals and averages only. Anything involving fewer than 5 people is
   hidden so nobody can be singled out. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  function small(n, min) { return n < min ? 'fewer than ' + min : U.num(n); }
  App.page({
    id: 'insights', title: 'Insights', perm: 'insights',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      var loc = ctx.locationId ? b.locations.filter(function (l) { return l.id === ctx.locationId; })[0] : b.locations[0];
      return S.insights(loc.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var min = r.small_counts_hidden_below || 5;
        var change = r.cupds_previous ? Math.round((r.cupds - r.cupds_previous) / r.cupds_previous * 100) : null;
        var maxR = Math.max.apply(null, r.rating_split.map(function (x) { return x.count; }).concat([1]));
        el.innerHTML =
          (b.locations.length > 1 ? '<p class="muted">' + U.esc(loc.name) + (ctx.locationId ? '' : ' · choose another location at the top') + '</p>' : '') +
          '<section class="blk"><div class="blk-head"><h2>Last 28 days</h2><p>From coffees people logged at your café in the Cupd. app.</p></div>' +
          '<div class="kpis">' +
            '<div class="kpi"><span>Cupds logged</span><b>' + U.num(r.cupds) + '</b><small>' + (change == null ? '' : (change >= 0 ? '+' : '') + change + '% on the 28 days before') + '</small></div>' +
            '<div class="kpi"><span>People</span><b>' + small(r.people, min) + '</b><small>' + small(r.new_people, min) + ' logged here for the first time</small></div>' +
            '<div class="kpi"><span>Average rating</span><b>' + r.rating.toFixed(1) + '</b><small>from ' + U.num(r.ratings) + ' ratings</small></div>' +
            '<div class="kpi"><span>Want to try</span><b>' + small(r.want_to_try, min) + '</b><small>people saved your café</small></div>' +
          '</div></section>' +
          '<section class="blk two">' +
            U.chart({ title: 'Cupds per week', sub: 'Last 12 weeks', labelHead: 'week starting', valueHead: 'cupds',
              series: r.weeks.map(function (w) { return { label: U.short(w.week_start), value: w.cupds, tip: 'Week of ' + U.short(w.week_start) + ': ' + w.cupds + ' cupds' }; }) }) +
            U.hbars({ title: 'Most logged drinks', sub: 'Last 28 days', rows: r.top_drinks.map(function (d) { return { label: d.name, value: d.count }; }) }) +
          '</section>' +
          '<section class="blk"><div class="blk-head"><h2>Ratings</h2><p>Ratings belong to the people who posted them. You can’t edit or remove them, but you can report a post that breaks the community guidelines.</p></div>' +
            U.hbars({ title: 'How people rated their coffee', rows: r.rating_split.slice().reverse().map(function (x) { return { label: x.stars + ' ★', value: x.count, text: small(x.count, min) }; }) }) +
          '</section>' +
          '<p class="note">' + (S.mode === 'supabase' ? '' : 'Sample figures for a fictional café. ') + 'Insights count cupds logged in the app, not everyone who visits. Counts under ' + min + ' are hidden to protect people’s privacy.</p>';
      });
    },
  });
})();
