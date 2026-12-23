/* Billing (Owners only, contract §11). One Cupd. Treats subscription per
   café. Start → review → Stripe Checkout → back here → "Confirming" until
   the verified webhook has switched Treats on. Coming back from Checkout
   never switches anything on by itself. Card, invoices and cancelling are
   in Stripe's Customer Portal (simulated in the preview).
   Ending Treats never touches the free café profile or the team. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var STATE = {
    active: ['On', 'status-good'], past_due: ['Payment problem', 'status-bad'], honour: ['Ended · rewards only', 'status-warn'],
    paused: ['Ended', 'status-off'], none: ['Off', 'status-off'],
  };
  var confirmedOnce = {};

  App.page({
    id: 'billing', title: 'Billing', perm: 'billing.view',
    render: function (ctx, el) {
      var S = ctx.S, cfg = (window.CUPD_BUSINESS || {}).billing || {};
      var qs = new URLSearchParams(location.search), retBiz = qs.get('business_id');
      var live = S.mode === 'supabase', canBuy = !live || cfg.checkoutEnabled;
      var cafes = ctx.me.businesses.filter(function (x) { return x.permissions.indexOf('billing.view') !== -1; });
      cafes.sort(function (a, c) { return (a.id === ctx.business.id ? -1 : 0) - (c.id === ctx.business.id ? -1 : 0); });

      return Promise.all([S.treatsPlan()].concat(cafes.map(function (c) { return S.treatsStatus(c.id); }))).then(function (all) {
        var plan = all[0];
        if (!plan.ok) return U.error(el, plan);
        var price = U.money2(plan.price_minor, plan.currency);
        var rows = cafes.map(function (c, i) { return { cafe: c, st: all[i + 1].ok ? all[i + 1] : { state: 'none' } }; });
        var retCafe = cafes.filter(function (c) { return c.id === retBiz; })[0];
        var h = '';

        if (qs.get('checkout') === 'success' && retCafe) h += '<section class="banner banner-wait" id="bl-confirm" role="status" aria-live="polite"><p><strong>Confirming your payment…</strong> This usually takes a few seconds. Treats switches on at ' + U.esc(retCafe.name) + ' as soon as Stripe confirms it.</p></section>';
        if (qs.get('checkout') === 'cancelled') h += '<section class="banner"><p><strong>Checkout cancelled.</strong> Nothing was charged. You can start again whenever you like.</p></section>';
        if (qs.get('portal') === 'return' && retCafe) h += '<section class="banner banner-good" role="status"><p><strong>Back from Stripe.</strong> Any changes you made for ' + U.esc(retCafe.name) + ' are shown below.</p></section>';
        if (!canBuy) h += '<section class="banner"><p><strong>Cupd. Treats sign-up isn’t open yet.</strong> Your café profile is free and fully yours in the meantime.</p></section>';
        h += '<p class="ap-test">Test mode · no real payments' + (live ? '' : ' · Stripe is simulated in this preview') + '</p>';

        h += '<section class="blk"><div class="blk-head"><h2>Cupd. Treats</h2><p>' + U.esc(price) + ' a month for each café. No trial, no set-up fee, cancel any time.</p></div>' +
          '<ul class="bl-locs">' + rows.map(function (x) {
            var c = x.cafe, s = x.st, st = STATE[s.state] || [s.state, ''], detail = '', action = '';
            if (s.confirming) { st = ['Confirming', 'status-warn']; detail = 'Payment received. Waiting for Stripe to confirm it…'; }
            else if (s.state === 'pilot' || s.source === 'pilot') {
              // Private pilot entitlement (treats_entitlements, source 'pilot'): no Stripe subscription, nothing to manage or pay.
              st = ['Pilot', 'status-good']; detail = 'Private pilot. Treats is on for this café and no payment is taken.';
            }
            else if (s.state === 'active') {
              detail = s.cancel_at_period_end ? 'Ends on ' + U.date(s.current_period_end) + '. It won’t renew. Customers can then redeem rewards they’ve earned for 30 days.' : 'Renews on ' + U.date(s.current_period_end) + ' · ' + price + (s.card ? ' · ' + s.card : '');
              action = '<button type="button" class="btn btn-ghost btn-sm" data-portal="' + U.esc(c.id) + '">Manage in Stripe</button>';
            } else if (s.state === 'past_due') {
              detail = 'We couldn’t take the last payment. Stamps keep working while Stripe retries. Update the card to keep Treats on.';
              action = '<button type="button" class="btn btn-sm" data-portal="' + U.esc(c.id) + '">Update card</button>';
            } else {
              detail = s.state === 'honour' ? 'Ended on ' + U.date(s.treats_end) + '. Customers can redeem rewards they’ve already earned until ' + U.date(s.honour_until) + '. No new stamps or members.'
                : s.state === 'paused' ? 'Ended. Customers’ stamps are kept for 24 months, so they’re still there if you restart.'
                : 'Not started. Add a digital stamp card for your regulars.';
              action = canBuy ? '<button type="button" class="btn btn-sm" data-start="' + U.esc(c.id) + '">' + (s.state === 'none' ? 'Start Treats' : 'Restart Treats') + '</button>' : '';
            }
            if (c.permissions.indexOf('billing.manage') === -1) action = '';
            return '<li><div><b>' + U.esc(c.name) + '</b><span class="muted">' + U.esc(c.cafe_address || '') + '</span></div>' +
              '<div><span class="status ' + st[1] + '">' + st[0] + '</span><p>' + U.esc(detail) + '</p></div><div class="bl-act">' + action + '</div></li>';
          }).join('') + '</ul></section>';

        h += '<section class="blk"><div class="blk-head"><h2>Good to know</h2></div><ul class="plain">' +
          '<li>Your café profile, insights and team are free, with or without Treats.</li>' +
          '<li>Each café has its own subscription. Only owners can start, change or cancel it.</li>' +
          '<li>Cancelling takes effect at the end of the month you’ve paid for. After that, customers have 30 days to redeem rewards they’ve earned.</li>' +
          '<li>Customers’ stamps are kept for 24 months after Treats ends, with 30 days’ notice before any expire.</li>' +
          '<li>Invoices, card details and cancelling are in Stripe’s secure Customer Portal. Cupd. never sees your card number.</li></ul></section>';
        if (S.dev) h += devTools(rows);
        el.innerHTML = h;

        U.$$('[data-start]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var c = cafes.filter(function (x) { return x.id === btn.getAttribute('data-start'); })[0];
            U.dialog({
              title: 'Start Cupd. Treats at ' + c.name,
              html: '<dl class="review"><dt>Café</dt><dd>' + U.esc(c.name) + '<br><span class="muted">' + U.esc(c.cafe_address || '') + '</span></dd><dt>Price</dt><dd>' + U.esc(price) + ' a month, billed monthly</dd><dt>Starts</dt><dd>As soon as Stripe confirms your payment</dd><dt>Cancel</dt><dd>Any time. It stops at the end of the paid month.</dd></dl>' +
                '<p class="note">You’ll enter your card on Stripe’s secure checkout page' + (live ? '' : ' (simulated in this preview: no real payment)') + '. Your café profile stays free whatever you decide.</p>',
              buttons: [{ label: 'Not now', value: '', ghost: true }, { label: 'Continue to secure checkout', value: 'go' }],
            }).then(function (v) {
              if (v !== 'go') return;
              U.busy(btn, true);
              S.treatsCheckout(c.id).then(function (x) { U.busy(btn, false); if (!x.ok) return U.toast(S.message(x.code)); location.href = x.url; });
            });
          });
        });
        U.$$('[data-portal]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            U.busy(btn, true);
            S.treatsPortal(btn.getAttribute('data-portal')).then(function (x) { U.busy(btn, false); if (!x.ok) return U.toast(S.message(x.code)); location.href = x.url; });
          });
        });
        U.$$('[data-dev]', el).forEach(function (x) {
          x.addEventListener('click', function () { S.dev[x.getAttribute('data-dev')](x.getAttribute('data-b')).then(function () { U.toast('Simulated.'); location.replace('/business/app/billing/'); }); });
        });

        /* After Checkout: poll business_treats_status until the webhook has run. */
        if (qs.get('checkout') === 'success' && retCafe) {
          var tries = 0;
          (function poll() {
            S.treatsStatus(retCafe.id).then(function (x) {
              var box = U.$('#bl-confirm'); if (!box) return;
              if (x.ok && (x.state === 'active' || x.state === 'past_due') && !x.confirming) {
                if (!confirmedOnce[retCafe.id]) { confirmedOnce[retCafe.id] = true; return ctx.render(); }
                box.className = 'banner banner-good';
                box.innerHTML = '<p><strong>Treats is on at ' + U.esc(retCafe.name) + '.</strong> Stripe confirmed your payment. Next, set up your Treats card.</p><p><a class="btn btn-sm" href="/business/app/programme/">Set up the Treats card</a> <a class="link-btn" href="/business/app/billing/">Done</a></p>';
                return;
              }
              if (x.ok && !x.confirming && tries > 3) { box.className = 'banner banner-bad'; box.innerHTML = '<p><strong>We didn’t receive a payment.</strong> Nothing was charged. Try again from the list below.</p>'; return; }
              if (++tries > 20) { box.innerHTML = '<p><strong>Still confirming.</strong> This can take a minute. Treats switches on as soon as Stripe confirms; you can leave this page.</p>'; return; }
              setTimeout(poll, 1500);
            });
          })();
        }
      });

      function devTools(rows) {
        return '<details class="devtools"><summary>Preview tools: try other billing situations</summary><div class="devtools-body">' + rows.map(function (x) {
          var id = U.esc(x.cafe.id);
          return '<p><b>' + U.esc(x.cafe.name) + '</b> ' +
            '<button type="button" class="link-btn" data-dev="setPastDue" data-b="' + id + '">payment fails</button> · ' +
            '<button type="button" class="link-btn" data-dev="restoreTreats" data-b="' + id + '">back to normal</button> · ' +
            '<button type="button" class="link-btn" data-dev="endTreats" data-b="' + id + '">Treats ends (30 days of rewards only)</button> · ' +
            '<button type="button" class="link-btn" data-dev="pauseTreats" data-b="' + id + '">the 30 days are over</button></p>';
        }).join('') + '<p class="muted">These stand in for Stripe events and the passage of time. They only change this preview.</p></div></details>';
      }
    },
  });
})();
