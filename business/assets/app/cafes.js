/* My cafés: every café you can manage, your role at each, and the claims
   you've sent. Also where people land when they have no approved café yet. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var CLAIM = { pending: ['We’re checking', 'status-warn'], approved: ['Approved', 'status-good'], rejected: ['Not approved', 'status-off'] };
  App.page({
    id: 'cafes', title: 'My cafés', perm: null, locationPicker: false,
    render: function (ctx, el) {
      var S = ctx.S, me = ctx.me;
      return S.myClaims().then(function (c) {
        var claims = c.ok ? c.claims : [];
        var biz = me.businesses;
        var h = '';
        if (!biz.length) {
          h += '<section class="blk welcome"><h2>Welcome, ' + U.esc((me.user.name || '').split(' ')[0] || 'there') + '.</h2>' +
            (claims.some(function (x) { return x.status === 'pending'; }) ?
              '<p>Your claim is with us. A person at Cupd. is checking it, and we’ll email ' + U.esc(me.user.email) + ' when it’s approved. Then you can start editing your café here.</p>' :
              '<p>You don’t manage a café on Cupd. yet. Claim yours: it’s free and we check every claim by hand.</p>') +
            '<p><a class="btn" href="/cafes/claim/">Claim a café</a> <a class="btn btn-ghost" href="/cafes/demo/">Explore the demo</a></p></section>';
        } else {
          h += '<section class="blk"><div class="blk-head"><h2>Cafés you manage</h2><p>Switch between them with the picker at the top.</p></div><ul class="my-cafes">' + biz.map(function (b) {
            return '<li><div><b>' + U.esc(b.name) + '</b><span class="muted">You’re ' + (U.role(b.role) === 'Owner' ? 'the Owner' : 'an ' + U.esc(U.role(b.role))) + '</span></div><ul>' + b.locations.map(function (l) {
              return '<li><span>' + U.esc(l.name) + '<small class="muted"> ' + U.esc(l.address || '') + '</small></span><span class="status ' + (l.entitled ? 'status-good' : 'status-off') + '">Treats ' + (l.entitled ? 'on' : 'off') + '</span></li>';
            }).join('') + '</ul><p><button type="button" class="btn btn-sm" data-open="' + U.esc(b.id) + '">Open dashboard</button></p></li>';
          }).join('') + '</ul></section>';
        }
        h += '<section class="blk"><div class="blk-head"><h2>Your claims</h2><p>' + (claims.length ? 'Claims you’ve sent from this account.' : 'No claims yet.') + '</p></div>' +
          (claims.length ? '<ul class="claims">' + claims.map(function (x) {
            var st = CLAIM[x.status] || [x.status, ''];
            return '<li><div><b>' + U.esc(x.cafe_name) + '</b><span class="muted">' + U.esc(x.address || '') + ' · sent ' + U.date(x.submitted_at) + '</span></div><span class="status ' + st[1] + '">' + st[0] + '</span>' +
              (x.status === 'pending' && S.dev ? '<button type="button" class="link-btn" data-approve="' + U.esc(x.id) + '" title="Stands in for Cupd. approving the claim">Preview: approve</button>' : '') + '</li>';
          }).join('') + '</ul>' : '') +
          '<p><a class="link-btn" href="/cafes/claim/">Claim another café →</a></p></section>';
        h += '<section class="blk"><div class="blk-head"><h2>Invites</h2></div><p class="muted">' + (me.invites ? 'You have ' + me.invites + ' invite waiting. Open the link in the email to accept it.' : 'When a café invites you to its team, it appears here.') + '</p></section>';
        el.innerHTML = h;
        U.$$('[data-open]', el).forEach(function (bt) { bt.addEventListener('click', function () { localStorage.setItem('cupd-biz-business', bt.getAttribute('data-open')); location.href = '/business/app/'; }); });
        U.$$('[data-approve]', el).forEach(function (bt) {
          bt.addEventListener('click', function () { S.dev.approveClaim(bt.getAttribute('data-approve')).then(function () { U.toast('Approved (preview). Welcome to your café.'); location.href = '/business/app/onboarding/'; }); });
        });
      });
    },
  });
})();
