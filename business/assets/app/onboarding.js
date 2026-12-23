/* Set-up checklist: from an approved claim to a complete café profile.
   Every tick is worked out from what's saved (CupdBizApp.checklist), so
   it can't drift. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;

  App.page({
    id: 'onboarding', title: 'Set-up checklist', perm: 'profile.edit',
    render: function (ctx, el) {
      var b = ctx.business;
      return App.checklist(ctx).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var items = r.items, done = items.filter(function (i) { return i.done; }).length;
        var pct = Math.round(100 * done / items.length), next = items.filter(function (i) { return !i.done; })[0];
        el.innerHTML = '<section class="blk" aria-labelledby="ck-h"><div class="blk-head"><h2 id="ck-h">' + U.esc(b.name) + '</h2><p>' + done + ' of ' + items.length + ' done</p></div>' +
          '<div class="meter" role="progressbar" aria-label="Set-up progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i data-w="' + pct + '"></i></div>' +
          '<ol class="ck-list">' + items.map(function (i) {
            var isNext = next && next.id === i.id;
            return '<li class="ck-item ck-' + (i.done ? 'done' : 'todo') + (isNext ? ' is-next' : '') + '"><span class="ck-mark" aria-hidden="true">' + (i.done ? '✓' : '') + '</span>' +
              '<div class="ck-body"><h3>' + U.esc(i.t) + ' <span class="ck-state">' + (i.done ? 'Done' : 'To do') + '</span></h3><p>' + U.esc(i.d) + '</p></div>' +
              '<a class="btn btn-small' + (isNext ? '' : ' btn-ghost') + '" href="' + i.href + '">' + (i.done ? 'Edit' : 'Start') + '<span class="vh"> – ' + U.esc(i.t) + '</span></a></li>';
          }).join('') + '</ol>' +
          '<p class="note">' + (done === items.length ? 'All done. Your profile is complete. Keep the hours and menu up to date' + (ctx.treatsOn ? ', and <a href="/business/app/billing/">add Cupd. Treats</a> whenever you’re ready.' : '.')
            : 'Each step is ticked as soon as it’s saved. Saved changes are live in the Cupd. app straight away.') + '</p></section>';
        U.paint(el);
      });
    },
  });
})();
