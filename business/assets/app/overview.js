/* Overview: how complete the café page is, what people log there, and
   what to do next. Treats figures only appear for entitled locations. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U, P = window.CupdPreview;

  App.page({
    id: 'overview', title: 'Overview', perm: 'dashboard',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      var loc = ctx.locationId ? b.locations.filter(function (l) { return l.id === ctx.locationId; })[0] : b.locations[0];
      var canProfile = ctx.can('profile');
      return Promise.all([
        canProfile ? S.profile(loc.id) : Promise.resolve(null),
        ctx.can('insights') ? S.insights(loc.id) : Promise.resolve(null),
        canProfile ? S.checklist(b.id) : Promise.resolve(null),
      ]).then(function (r) {
        var pr = r[0] && r[0].ok ? r[0] : null, ins = r[1] && r[1].ok ? r[1] : null, ck = r[2] && r[2].ok ? r[2] : null;
        var items = ck ? ((ck.locations.filter(function (l) { return l.id === loc.id; })[0] || ck.locations[0] || {}).items || []) : [];
        var done = items.filter(function (i) { return i.done; }).length;
        var h = '';

        if (b.payment_problem && ctx.can('subscription')) h += '<div class="banner banner-bad"><p><strong>A Treats payment failed.</strong> Stamps keep working while Stripe retries. Update the card to avoid interruption. Your café profile is not affected.</p><a class="btn" href="/business/app/billing/">Review billing</a></div>';
        if (pr && pr.draft) h += '<div class="banner banner-wait"><p><strong>You have unpublished changes.</strong> Customers still see the last published version of ' + U.esc(loc.name) + '.</p><a class="btn" href="/business/app/profile/">Review and publish</a></div>';
        if (pr && pr.pending_photos.length) h += '<p class="note">' + U.plural(pr.pending_photos.length, 'new photo') + ' waiting for review by Cupd. They appear on your page once approved, usually within a working day.</p>';

        h += '<div class="ov-grid"><div class="ov-main">';

        if (items.length) {
          var pct = Math.round(100 * done / items.length);
          h += '<section class="blk ov-setup" aria-labelledby="ov-s"><div class="blk-head"><h2 id="ov-s">' + (done === items.length ? 'Your page is complete' : 'Finish your café page') + '</h2><p>' + done + ' of ' + items.length + ' done · <a href="/business/app/onboarding/">checklist →</a></p></div>' +
            '<div class="meter" role="progressbar" aria-label="Set-up progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i data-w="' + pct + '"></i></div>' +
            (done < items.length ? '<p class="muted">Complete pages get more saves. Next: <strong>' + U.esc(LABEL[(items.filter(function (i) { return !i.done; })[0] || {}).id] || '') + '</strong>.</p>' : '<p class="muted">Keep it fresh: update the menu and hours whenever they change.</p>') +
            '</section>';
        }

        if (ins) {
          var min = ins.small_counts_hidden_below || 5;
          h += '<section class="blk" aria-labelledby="ov-k"><div class="blk-head"><h2 id="ov-k">Last 28 days</h2><p>' + U.esc(loc.name) + ' · <a href="/business/app/insights/">insights →</a></p></div>' +
            '<div class="kpis kpis-3">' +
            kpi(U.num(ins.cupds), 'Cupds logged', 'coffees people logged here') +
            kpi(ins.people < min ? '<' + min : U.num(ins.people), 'People', 'logged at your café') +
            kpi(ins.rating.toFixed(1), 'Average rating', 'from ' + U.num(ins.ratings) + ' ratings') +
            '</div></section>';
        }

        h += '<section class="blk" aria-labelledby="ov-n"><div class="blk-head"><h2 id="ov-n">Next steps</h2></div><div class="ov-cards">';
        if (canProfile) h += card('Café profile', 'Story, photos, menu, hours and links. Changes save as a draft until you publish.', '/business/app/profile/', 'Edit your page');
        if (ctx.can('staff')) h += card('Team', 'Give an Editor access to the page, or Treats Staff access to the scanner. Free.', '/business/app/staff/', 'Manage team');
        if (loc.entitled) h += card('Cupd. Treats is on', 'Stamp customers’ Treats Cards from any phone with a camera.', '/business/scan/', 'Open the scanner');
        else if (ctx.can('subscription')) h += card('Add Cupd. Treats', 'A digital stamp card for ' + U.esc(loc.name) + ', £19.99 a month. Your profile stays free either way.', '/business/app/billing/', 'See Treats');
        h += '</div></section></div>';

        if (pr) {
          var pub = JSON.parse(JSON.stringify(pr.published));
          pub.name = pr.business_name; pub.address = pr.location.address; pub.claimed = true; pub.stats = pr.stats;
          h += '<aside class="ov-phone" aria-labelledby="ov-p"><h2 id="ov-p" class="ov-phone-h">What customers see now</h2><div id="ov-ph">' +
            P.cafe(pub, { size: 'small', label: 'Published page for ' + pr.business_name, treats: loc.entitled ? 'Collect stamps here' : null }) +
            '</div><p class="note">' + (pr.published_at ? 'Published ' + U.esc(U.when(pr.published_at)) + '.' : 'Not published yet.') + '</p></aside>';
        }
        h += '</div>';
        el.innerHTML = h;
        if (pr) P.paint(U.$('#ov-ph'));
        U.paint(el);
      });
    },
  });

  var LABEL = { story: 'Tell your story', cover: 'Add a cover photo', menu: 'Add your menu', hours: 'Confirm your opening hours', links: 'Add your links', team: 'Invite your team', preview: 'Preview your page' };
  App.CHECK_LABELS = LABEL;
  function kpi(v, k, d) { return '<div class="kpi"><span class="kpi-v">' + U.esc(v) + '</span><span class="kpi-k">' + U.esc(k) + '</span>' + (d ? '<span class="kpi-d">' + U.esc(d) + '</span>' : '') + '</div>'; }
  function card(t, p, href, cta) { return '<article class="ov-card"><h3>' + U.esc(t) + '</h3><p>' + p + '</p><a class="btn btn-small btn-ghost" href="' + href + '">' + U.esc(cta) + '</a></article>'; }
})();
