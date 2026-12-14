/* My cafés: every café you're on the team of, invitations waiting for
   you, and the claims you've sent (contract §4–§6). Also where people land
   when they have no café yet. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var TREATS = { active: ['Treats on', 'status-good'], past_due: ['Treats · payment problem', 'status-bad'], honour: ['Treats ended · rewards only', 'status-warn'], paused: ['Treats ended', 'status-off'], none: ['Treats off', 'status-off'] };

  function claimState(x) {
    if (x.status === 'approved') return ['Approved', 'status-good'];
    if (x.status === 'rejected') return ['Not approved', 'status-off'];
    if (x.review_state === 'needs_info') return ['We need more information', 'status-bad'];
    return ['We’re checking', 'status-warn'];
  }

  App.page({
    id: 'cafes', title: 'My cafés', perm: null,
    render: function (ctx, el) {
      var S = ctx.S, me = ctx.me;
      var CLAIM = S.demo ? '/cafes/#claim' : '/cafes/claim/';   // the demo never opens the real claim page
      return S.myClaims().then(function (c) {
        var claims = c.ok ? c.claims : [], cafes = me.businesses, invites = me.invitations || [];
        var h = '';
        if (!me.user.email_confirmed) h += '<div class="banner banner-wait"><p><strong>Confirm your email address.</strong> Open the link we sent to ' + U.esc(me.user.email) + '. You need to before you can accept invitations.</p></div>';

        if (invites.length) h += '<section class="blk"><div class="blk-head"><h2>Invitations</h2><p>Cafés that have invited ' + U.esc(me.user.email) + '.</p></div><ul class="my-cafes">' + invites.map(function (i) {
          return '<li><div><b>' + U.esc(i.cafe_name) + '</b><span class="muted">As ' + U.esc(U.role(i.role)) + ' · expires ' + U.esc(U.short(i.expires_at)) + '</span></div>' +
            '<p class="my-act"><button type="button" class="btn btn-sm" data-accept="' + U.esc(i.invitation_id) + '">Accept</button><button type="button" class="btn btn-ghost btn-sm" data-decline="' + U.esc(i.invitation_id) + '">Decline</button></p></li>';
        }).join('') + '</ul></section>';

        if (!cafes.length) {
          var pending = claims.some(function (x) { return x.status === 'pending' && x.review_state !== 'needs_info'; });
          h += '<section class="blk welcome"><h2>Welcome, ' + U.esc((me.user.name || '').split(' ')[0] || 'there') + '.</h2>' +
            (pending ? '<p>Your claim is with us. A person at Cupd. checks every claim, and we’ll email ' + U.esc(me.user.email) + ' when it’s been reviewed. Then you can start on your café profile here.</p>'
              : '<p>You’re not on a café team yet. Claim your café, it’s free, or ask the owner to invite ' + U.esc(me.user.email) + '.</p>') +
            '<p><a class="btn" href="' + CLAIM + '">Claim a café</a> <a class="btn btn-ghost" href="/cafes/demo/">Try the demo</a></p></section>';
        } else {
          h += '<section class="blk"><div class="blk-head"><h2>Your cafés</h2><p>' + U.plural(cafes.length, 'café') + '</p></div><ul class="my-cafes">' + cafes.map(function (b) {
            var t = TREATS[b.treats.state] || TREATS.none, dash = b.permissions.indexOf('profile.edit') !== -1;
            return '<li><div><b>' + U.esc(b.name) + '</b><span class="muted">' + U.esc(b.cafe_address || '') + '</span><span class="muted">You’re ' + (b.role === 'owner' ? 'an owner' : b.role === 'editor' ? 'an editor' : 'Treats Staff') + '</span></div>' +
              (ctx.treatsOn ? '<span class="status ' + t[1] + '">' + t[0] + '</span>' : '') +
              '<p class="my-act"><button type="button" class="btn btn-sm" data-open="' + U.esc(b.id) + '" data-to="' + (dash ? '/business/app/' : '/business/scan/') + '">' + (dash ? 'Open' : 'Open the scanner') + '</button></p></li>';
          }).join('') + '</ul></section>';
        }

        h += '<section class="blk"><div class="blk-head"><h2>Your claims</h2><p>' + (claims.length ? 'Claims you’ve sent from this account.' : 'No claims yet.') + '</p></div>' +
          (claims.length ? '<ul class="claims">' + claims.map(function (x) {
            var st = claimState(x), again = x.status === 'rejected' || x.review_state === 'needs_info';
            return '<li><div><b>' + U.esc(x.cafe_name) + '</b><span class="muted">' + U.esc(x.cafe_address || '') + ' · sent ' + U.esc(U.date(x.created_at)) + '</span>' +
              (x.review_message ? '<p class="claim-msg"><b>From Cupd.:</b> ' + U.esc(x.review_message) + '</p>' : '') + '</div>' +
              '<span class="status ' + st[1] + '">' + st[0] + '</span>' +
              (again ? '<a class="btn btn-sm" href="' + (S.demo ? CLAIM : '/cafes/claim/?cafe=' + encodeURIComponent(x.cafe_id)) + '">' + (x.review_state === 'needs_info' ? 'Add information' : 'Send again') + '</a>' : '') +
              (x.status === 'approved' && x.business_id ? '<button type="button" class="btn btn-ghost btn-sm" data-open="' + U.esc(x.business_id) + '" data-to="/business/app/onboarding/">Set up</button>' : '') +
              (x.status === 'pending' && S.dev ? '<span class="dev-row">Preview, as Cupd.: <button type="button" class="link-btn dev-only" data-dev="approveClaim" data-id="' + U.esc(x.claim_id) + '">approve</button> · <button type="button" class="link-btn dev-only" data-dev="requestInfo" data-id="' + U.esc(x.claim_id) + '">ask for more</button> · <button type="button" class="link-btn dev-only" data-dev="rejectClaim" data-id="' + U.esc(x.claim_id) + '">turn down</button></span>' : '') + '</li>';
          }).join('') + '</ul>' : '') +
          '<p><a class="link-btn" href="' + CLAIM + '">Claim a café →</a></p></section>';
        el.innerHTML = h;

        U.$$('[data-open]', el).forEach(function (bt) { bt.addEventListener('click', function () { localStorage.setItem('cupd-biz-business', bt.getAttribute('data-open')); location.href = bt.getAttribute('data-to'); }); });
        U.$$('[data-accept]', el).forEach(function (bt) {
          bt.addEventListener('click', function () {
            U.busy(bt, true);
            S.invitationAcceptMine(bt.getAttribute('data-accept')).then(function (x) {
              U.busy(bt, false);
              if (!x.ok) return U.toast(S.message(x.code));
              localStorage.setItem('cupd-biz-business', x.business_id); U.toast('You’re on the team.'); location.reload();
            });
          });
        });
        U.$$('[data-decline]', el).forEach(function (bt) {
          bt.addEventListener('click', function () {
            S.invitationDeclineMine(bt.getAttribute('data-decline')).then(function (x) { if (!x.ok) return U.toast(S.message(x.code)); U.toast('Invitation declined.'); location.reload(); });
          });
        });
        U.$$('[data-dev]', el).forEach(function (bt) {
          bt.addEventListener('click', function () { S.dev[bt.getAttribute('data-dev')](bt.getAttribute('data-id')).then(function () { U.toast('Simulated.'); location.reload(); }); });
        });
      });
    },
  });
})();
