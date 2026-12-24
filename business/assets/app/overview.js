/* Overview: how complete the café profile is, what people log there, the
   Treats state and what to do next. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U, P = window.CupdPreview;

  App.page({
    id: 'overview', title: 'Overview', perm: 'profile.edit',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business, st = ctx.treatsState();
      var owner = ctx.can('billing.view');
      return Promise.all([
        App.checklist(ctx),
        ctx.can('insights.view') ? S.cafeInsights(b.cafe_id) : Promise.resolve(null),
        owner && ctx.treatsOn ? S.treatsStatus(b.id) : Promise.resolve(null),
        window.CupdTreatsSteps ? window.CupdTreatsSteps.load(ctx) : Promise.resolve([]),
      ]).then(function (r) {
        var ck = r[0].ok ? r[0] : null, ins = r[1] && r[1].ok ? r[1] : null, ts = r[2] && r[2].ok ? r[2] : null;
        var pr = ck ? ck.profile : null, items = ck ? ck.items : [];
        var done = items.filter(function (i) { return i.done; }).length;
        var h = '';

        /* v2.6.0 notices ("<café> is verified" / "manage <café> on Cupd."):
           "got it" dismisses on the server, so the app hides it too. */
        var notices = ((ctx.me && ctx.me.notices) || []).filter(function (n) { return n.cafe_id === b.cafe_id; });
        notices.forEach(function (n) {
          var text = n.kind === 'management_access'
            ? 'You can now manage ' + U.esc(b.name) + '’s free profile on Cupd. There’s nothing to claim again.'
            : U.esc(b.name) + ' is verified. You can now manage its free profile, here and in the Cupd. app.';
          h += '<div class="banner" data-notice="' + U.esc(n.notice_id) + '"><p><strong>' + text + '</strong></p><button type="button" class="btn btn-small btn-ghost" data-dismiss-notice="' + U.esc(n.notice_id) + '">got it</button></div>';
        });

        h += statusStrip(ctx, st, ts, owner);

        if (st === 'past_due' && owner) h += '<div class="banner banner-bad"><p><strong>A Treats payment failed.</strong> Stamps keep working while Stripe retries. Update the card to avoid Treats ending. Your café profile isn’t affected.</p><a class="btn" href="/business/app/billing/">Review billing</a></div>';
        if (st === 'honour') h += '<div class="banner banner-wait"><p><strong>Treats has ended.</strong> Customers can still redeem rewards they’ve earned' + (ts && ts.honour_until ? ' until ' + U.esc(U.date(ts.honour_until)) : '') + ', but no new stamps can be added. Your café profile isn’t affected.</p>' + (owner ? '<a class="btn" href="/business/app/billing/">Restart Treats</a>' : '') + '</div>';
        if (st === 'paused' && owner) h += '<p class="note">Treats has ended at ' + U.esc(b.name) + '. Customers keep their stamps for 24 months if you start it again.</p>';

        h += '<div class="ov-grid"><div class="ov-main">';
        if (items.length) {
          var pct = Math.round(100 * done / items.length), next = items.filter(function (i) { return !i.done; })[0];
          h += '<section class="blk ov-setup" aria-labelledby="ov-s"><div class="blk-head"><h2 id="ov-s">' + (next ? 'Finish your café profile' : 'Your profile is complete') + '</h2><p>' + done + ' of ' + items.length + ' done · <a href="/business/app/onboarding/">checklist →</a></p></div>' +
            '<div class="meter" role="progressbar" aria-label="Set-up progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i data-w="' + pct + '"></i></div>' +
            (next ? '<p class="muted">Next: <a href="' + next.href + '"><strong>' + U.esc(next.t) + '</strong></a>.</p>' : '<p class="muted">Keep it fresh: update the menu and hours whenever they change.</p>') + '</section>';
        }
        h += treatsSteps(r[3] || []);
        if (ins) {
          var few = 'fewer than ' + (ins.suppression_threshold || 5), n = function (v) { return v == null ? few : U.num(v); };
          h += '<section class="blk" aria-labelledby="ov-k"><div class="blk-head"><h2 id="ov-k">Last 28 days</h2><p><a href="/business/app/insights/">insights →</a></p></div>' +
            '<div class="kpis kpis-3">' +
            kpi(n(ins.cupds), 'Cupds logged', 'coffees people logged here') +
            kpi(n(ins.people), 'People', 'logged at your café') +
            kpi(ins.rating.count != null ? ins.rating.average.toFixed(1) + '/10' : '—', 'Average rating', ins.rating.count != null ? 'from ' + U.num(ins.rating.count) + ' ratings' : 'not enough ratings yet') +
            '</div></section>';
        }
        h += '<section class="blk" aria-labelledby="ov-n"><div class="blk-head"><h2 id="ov-n">Next steps</h2></div><div class="ov-cards">';
        h += card('Café profile', 'Story, photos, menu, coffee, hours and links. Saved changes are live straight away.', '/business/app/profile/', 'Edit your profile');
        if (ctx.can('team.manage')) h += card('Team', ctx.treatsOn ? 'Invite people by email: Owners, Editors for the profile, or Treats Staff for the scanner. Free.' : 'Invite people by email: another Owner, or Editors to help with the profile. Free.', '/business/app/staff/', 'Manage team');
        if (st === 'active' || st === 'past_due') h += card('Cupd. Treats is on', 'Stamp customers’ Treats Cards from any phone with a camera.', '/business/scan/', 'Open the scanner');
        else if (ctx.treatsOn && ctx.can('billing.manage')) h += card(st === 'none' ? 'Add Cupd. Treats' : 'Restart Cupd. Treats', 'A digital stamp card for ' + U.esc(b.name) + ', ' + U.esc(U.treatsPrice()) + ' a month. Your profile stays free either way.', '/business/app/billing/', 'See Treats');
        h += '</div></section></div>';

        if (pr) {
          h += '<aside class="ov-phone" aria-labelledby="ov-p"><h2 id="ov-p" class="ov-phone-h">What customers see now</h2><div id="ov-ph">' +
            P.cafe({ cafe_name: pr.cafe_name, cafe_address: pr.cafe_address, claimed: true, owner: pr.fields, stats: pr.stats, media: pr.media.filter(function (m) { return m.content_status !== 'hidden'; }) },
              { size: 'small', label: 'Live profile for ' + pr.cafe_name, treats: st === 'active' || st === 'past_due' ? 'Collect stamps here' : st === 'honour' ? 'Redeem rewards until Treats ends' : null }) +
            '</div><p class="note">Signed-in Cupd. users see this in the app.</p></aside>';
        }
        h += '</div>';
        el.innerHTML = h;
        U.$$('[data-dismiss-notice]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var id = btn.getAttribute('data-dismiss-notice');
            U.busy(btn, true);
            S.dismissNotice(id).then(function (res) {
              if (!res.ok && res.code !== 'not_found') { U.busy(btn, false); U.toast(S.message(res.code)); return; }
              var box = btn.closest('[data-notice]');
              if (box) box.hidden = true;
              if (ctx.me && ctx.me.notices) ctx.me.notices = ctx.me.notices.filter(function (x) { return x.notice_id !== id; });
            });
          });
        });
        if (pr) P.paint(U.$('#ov-ph'));
        U.paint(el);
      });
    },
  });
  /* Treats set-up (owners, Treats switched on): the next undone step.
     Steps with done:null (optional, or unknown) don't count either way. */
  function treatsSteps(steps) {
    var counted = steps.filter(function (x) { return x.done !== null; });
    if (!counted.length) return '';
    var done = counted.filter(function (x) { return x.done; }).length, next = counted.filter(function (x) { return !x.done; })[0];
    if (!next) return '';
    var pct = Math.round(100 * done / counted.length);
    return '<section class="blk ov-setup" aria-labelledby="ov-t"><div class="blk-head"><h2 id="ov-t">Set up Cupd. Treats</h2><p>' + done + ' of ' + counted.length + ' done · <a href="/business/app/onboarding/#treats">checklist →</a></p></div>' +
      '<div class="meter" role="progressbar" aria-label="Treats set-up progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i data-w="' + pct + '"></i></div>' +
      '<p class="muted">Next: <a href="' + U.esc(next.href) + '"><strong>' + U.esc(next.label) + '</strong></a>' + (next.desc ? '. ' + U.esc(next.desc) : '.') + '</p></section>';
  }

  /* Treats and billing at a glance, with the scanner one tap away. */
  function statusStrip(ctx, st, ts, owner) {
    if (!ctx.treatsOn) return '';
    var scan = (st === 'active' || st === 'past_due' || st === 'honour') && ctx.can('loyalty.scan');
    var pill, line = '';
    if (ts && ts.source === 'pilot') { pill = ['Private pilot', 'status-good']; line = 'No payment during the pilot.'; }
    else if (ts && !(st === 'active' || st === 'past_due') && ts.confirming) { pill = ['Confirming payment', 'status-warn']; line = 'Waiting for Stripe to confirm. Please don’t pay again.'; }
    else if (st === 'active' && ts && ts.cancel_at_period_end) { pill = ['On · ending', 'status-warn']; line = 'Ends on ' + U.date(ts.current_period_end) + '. It won’t renew.'; }
    else if (st === 'active') { pill = ['On', 'status-good']; line = ts && ts.current_period_end ? 'Renews on ' + U.date(ts.current_period_end) + '.' : ''; }
    else if (st === 'past_due') { pill = ['Payment problem', 'status-bad']; line = 'Stripe will retry. Stamps keep working.'; }
    else if (st === 'honour') { pill = ['Ended · rewards only', 'status-warn']; line = ts && ts.honour_until ? 'Rewards can be redeemed until ' + U.date(ts.honour_until) + '.' : ''; }
    else if (st === 'paused') { pill = ['Ended', 'status-off']; }
    else { pill = ['Off', 'status-off']; line = owner ? 'Optional. ' + U.treatsPrice() + ' a month for this café.' : ''; }
    return '<section class="ov-status" aria-label="Cupd. Treats status"><div class="ov-status-info"><span class="ov-status-k">Cupd. Treats</span>' +
      '<span class="status ' + pill[1] + '">' + U.esc(pill[0]) + '</span>' + (line ? '<span class="ov-status-line">' + U.esc(line) + '</span>' : '') + '</div>' +
      '<div class="ov-status-act">' + (scan ? '<a class="btn" href="/business/scan/">Open the scanner</a>' : '') +
      (owner ? '<a class="btn btn-ghost" href="/business/app/billing/">' + (st === 'none' && !(ts && ts.confirming) ? 'Start Treats' : 'Billing') + '</a>' : '') + '</div></section>';
  }
  function kpi(v, k, d) { return '<div class="kpi"><span class="kpi-v">' + U.esc(v) + '</span><span class="kpi-k">' + U.esc(k) + '</span>' + (d ? '<span class="kpi-d">' + U.esc(d) + '</span>' : '') + '</div>'; }
  function card(t, p, href, cta) { return '<article class="ov-card"><h3>' + U.esc(t) + '</h3><p>' + p + '</p><a class="btn btn-small btn-ghost" href="' + href + '">' + U.esc(cta) + '</a></article>'; }
})();
