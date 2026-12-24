/* Set-up checklist: from an approved claim to a complete café profile.
   Every tick is worked out from what's saved (CupdBizApp.checklist), so
   it can't drift. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;

  /* Cupd. Treats set-up (owners, when Treats is switched on). done:null is
     optional or unknown: no tick, just an Edit link. */
  function treatsGroup(steps) {
    if (!steps.length) return '';
    var counted = steps.filter(function (x) { return x.done !== null; }), done = counted.filter(function (x) { return x.done; }).length;
    var next = counted.filter(function (x) { return !x.done; })[0];
    return '<section class="blk" id="treats" aria-labelledby="ck-t"><div class="blk-head"><h2 id="ck-t">Cupd. Treats</h2><p>' + done + ' of ' + counted.length + ' done</p></div>' +
      '<ol class="ck-list">' + steps.map(function (i) {
        var isNext = next && next.id === i.id, state = i.done === null ? 'Optional' : i.done ? 'Done' : 'To do';
        return '<li class="ck-item ck-' + (i.done ? 'done' : 'todo') + (isNext ? ' is-next' : '') + '"><span class="ck-mark" aria-hidden="true">' + (i.done ? '✓' : '') + '</span>' +
          '<div class="ck-body"><h3>' + U.esc(i.label) + ' <span class="ck-state">' + state + '</span></h3><p>' + U.esc(i.desc || '') + '</p></div>' +
          '<a class="btn btn-small' + (isNext ? '' : ' btn-ghost') + '" href="' + U.esc(i.href) + '">' + (i.done || i.done === null ? 'Edit' : 'Start') + '<span class="vh"> – ' + U.esc(i.label) + '</span></a></li>';
      }).join('') + '</ol></section>';
  }

  App.page({
    id: 'onboarding', title: 'Set-up checklist', perm: 'profile.edit',
    render: function (ctx, el) {
      var b = ctx.business;
      return Promise.all([App.checklist(ctx), window.CupdTreatsSteps ? window.CupdTreatsSteps.load(ctx) : Promise.resolve([])]).then(function (all) {
        var r = all[0], tsteps = all[1] || [];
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
            : 'Each step is ticked as soon as it’s saved. Saved changes are live in the Cupd. app straight away.') + '</p></section>' + treatsGroup(tsteps);
        U.paint(el);
      });
    },
  });
})();
