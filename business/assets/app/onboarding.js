/* Set-up checklist: from an approved claim to a complete café page.
   Every tick is worked out from saved state, so it can't drift. A step
   saved as a draft but not yet published says so. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;

  var STEPS = {
    story:   { t: 'Tell your story', d: 'A short tagline and a few lines on who you are: the roaster, the people, what makes a visit worth it.', href: '/business/app/profile/#story' },
    cover:   { t: 'Add a cover photo', d: 'The first thing people see. Bright, wide shots of the counter or the room work best. New photos are checked before they appear.', href: '/business/app/profile/#photos' },
    menu:    { t: 'Add your menu', d: 'Sections, prices and dietary tags. It doesn’t have to be everything: your regulars and what you’re known for.', href: '/business/app/profile/#menu' },
    hours:   { t: 'Confirm your opening hours', d: 'Split shifts and seasonal notes are fine. Tick “these hours are correct” so customers can trust them.', href: '/business/app/profile/#hours' },
    links:   { t: 'Add your links', d: 'Website, Instagram, TikTok, phone and email, plus details like oat milk or dog friendly.', href: '/business/app/profile/#links' },
    team:    { t: 'Invite your team', d: 'Editors help with the page. Treats Staff can only use the scanner. Team access is free.', href: '/business/app/staff/' },
    preview: { t: 'Preview your page', d: 'See the page exactly as customers will in the Cupd. app before you share it.', href: '/business/app/profile/#preview' },
  };

  App.page({
    id: 'onboarding', title: 'Set-up checklist', perm: 'profile',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.checklist(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var ls = ctx.locationId ? r.locations.filter(function (l) { return l.id === ctx.locationId; }) : r.locations;
        el.innerHTML = ls.map(function (l) {
          var items = l.items.filter(function (i) { return i.id !== 'team' || ctx.can('staff'); });
          var done = items.filter(function (i) { return i.done; }).length;
          var pct = Math.round(100 * done / items.length);
          var next = items.filter(function (i) { return !i.done; })[0];
          return '<section class="blk" aria-labelledby="ck-' + U.esc(l.id) + '"><div class="blk-head"><h2 id="ck-' + U.esc(l.id) + '">' + U.esc(l.name) + '</h2><p>' + done + ' of ' + items.length + ' done</p></div>' +
            '<div class="meter" role="progressbar" aria-label="Set-up progress for ' + U.esc(l.name) + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i data-w="' + pct + '"></i></div>' +
            '<ol class="ck-list">' + items.map(function (i) {
              var s = STEPS[i.id] || { t: i.id, d: '', href: '/business/app/profile/' };
              var state = i.done ? ['done', 'Done'] : i.draft_only ? ['draft', 'Saved, not published'] : ['todo', 'To do'];
              var cta = i.done ? 'Edit' : i.draft_only ? 'Review and publish' : 'Start';
              var isNext = next && next.id === i.id;
              return '<li class="ck-item ck-' + state[0] + (isNext ? ' is-next' : '') + '"><span class="ck-mark" aria-hidden="true">' + (i.done ? '✓' : '') + '</span>' +
                '<div class="ck-body"><h3>' + U.esc(s.t) + ' <span class="ck-state">' + state[1] + '</span></h3><p>' + U.esc(s.d) + '</p></div>' +
                '<a class="btn btn-small' + (isNext ? '' : ' btn-ghost') + '" href="' + s.href + '" data-loc="' + U.esc(l.id) + '">' + cta + '<span class="vh"> – ' + U.esc(s.t) + '</span></a></li>';
            }).join('') + '</ol>' +
            (done === items.length ? '<p class="note">All done. Your page is complete. Share it, or <a href="/business/app/billing/">add Cupd. Treats</a> when you’re ready.</p>' : '<p class="note">Progress saves as you go. Steps marked “saved, not published” are in your draft: customers see them once you publish.</p>') +
            '</section>';
        }).join('');
        U.$$('[data-loc]', el).forEach(function (a) {
          a.addEventListener('click', function () { if (!b.location_scope) localStorage.setItem('cupd-biz-loc:' + b.id, a.getAttribute('data-loc')); });
        });
        U.paint(el);
      });
    },
  });
})();
