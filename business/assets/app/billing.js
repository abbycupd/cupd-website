/* Billing (Owner only): one Cupd. Treats subscription per location.
   Journey: choose a location → review → Stripe Checkout → back here →
   "Confirming payment" until the verified webhook has updated the
   subscription → Treats set-up. Coming back from Checkout never unlocks
   anything by itself. Manage (invoices, card, cancel) goes to Stripe's
   Customer Portal; here it's simulated. */
(function () {
  'use strict';
  var confirmed = null;
  var App = window.CupdBizApp, U = App.U;
  var STATUS = {
    active: ['Treats on', 'status-good'], trialing: ['Treats on', 'status-good'], past_due: ['Payment failed', 'status-bad'],
    canceled: ['Treats ended', 'status-off'], none: ['Treats off', 'status-off'], incomplete: ['Payment incomplete', 'status-warn'],
  };
  App.page({
    id: 'billing', title: 'Billing', perm: 'subscription', locationPicker: false,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business, cfg = (window.CUPD_BUSINESS || {}).billing || {};
      var qs = new URLSearchParams(location.search);
      var live = S.mode === 'supabase';
      var canBuy = !live || cfg.checkoutEnabled;
      return S.billing(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var price = U.money2(r.price_minor);
        var h = '';
        /* return from Checkout */
        var sess = qs.get('session_id'), ret = qs.get('checkout');
        if (ret === 'success' && sess) h += '<section class="banner banner-wait" id="bl-confirm" role="status" aria-live="polite"><p><strong>Confirming your payment…</strong> This usually takes a few seconds. Treats switches on as soon as Stripe confirms it.</p></section>';
        if (ret === 'cancelled') h += '<section class="banner"><p><strong>Checkout cancelled.</strong> Nothing was charged. You can start again whenever you like.</p></section>';
        if (live && !cfg.checkoutEnabled) h += '<section class="banner"><p><strong>Cupd. Treats isn’t open yet.</strong> Your café page is free and fully yours in the meantime.</p></section>';
        if (r.mode === 'test') h += '<p class="ap-test">Test mode · no real payments' + (live ? '' : ' · checkout is simulated in this preview') + '</p>';

        h += '<section class="blk"><div class="blk-head"><h2>Cupd. Treats by location</h2><p>' + price + ' per location per month. Each location has its own subscription. Your café pages stay free either way.</p></div>' +
          '<ul class="bl-locs">' + r.locations.map(function (l) {
            var st = STATUS[l.status] || [l.status, ''];
            var s = l.subscription;
            var detail = '', action = '';
            if (l.checkout && l.checkout.status === 'confirming') { detail = 'Payment received. Confirming with Stripe…'; st = ['Confirming', 'status-warn']; }
            else if (l.status === 'active' || l.status === 'trialing') {
              detail = s.cancel_at_period_end ? 'Ends on ' + U.date(s.current_period_end) + '. It won’t renew.' : 'Renews on ' + U.date(s.current_period_end) + ' · ' + price;
              action = '<button type="button" class="btn btn-ghost btn-sm" data-manage>Manage</button>';
            } else if (l.status === 'past_due') {
              detail = 'We couldn’t take the last payment. Stripe will retry. Update your card to keep Treats on.';
              action = '<button type="button" class="btn btn-sm" data-manage>Update card</button>';
            } else {
              detail = l.status === 'canceled' ? 'Ended. Your members and their history are kept.' : 'Not started.';
              action = canBuy ? '<button type="button" class="btn btn-sm" data-start="' + U.esc(l.id) + '">' + (l.status === 'canceled' ? 'Restart Treats' : 'Start Treats') + '</button>' : '<a class="btn btn-ghost btn-sm" href="/treats/#for-cafes">Join the waiting list</a>';
            }
            return '<li><div><b>' + U.esc(l.name) + '</b><span class="muted">' + U.esc(l.address || '') + '</span></div>' +
              '<div><span class="status ' + st[1] + '">' + st[0] + '</span><p>' + U.esc(detail) + '</p></div><div class="bl-act">' + action + '</div></li>';
          }).join('') + '</ul></section>';

        h += '<section class="blk two"><div><div class="blk-head"><h2>Payment method</h2></div><p>' + U.esc(r.payment_method || 'None yet. You’ll add a card at checkout.') + '</p>' +
          (r.payment_method ? '<button type="button" class="btn btn-ghost btn-sm" data-manage>Manage in Stripe</button>' : '') + '</div>' +
          '<div><div class="blk-head"><h2>Invoices</h2></div>' + (r.invoices.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Location</th><th>Number</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>' +
            r.invoices.map(function (i) { return '<tr><td>' + U.date(i.date) + '</td><td>' + U.esc(i.location || '') + '</td><td>' + U.esc(i.number) + '</td><td class="num">' + U.money2(i.amount) + '</td><td>' + (i.status === 'paid' ? 'Paid' : '<span class="status status-bad">Unpaid</span>') + '</td></tr>'; }).join('') +
            '</tbody></table></div>' : '<p class="muted">No invoices yet.</p>') + '</div></section>';

        h += '<section class="blk"><div class="blk-head"><h2>Good to know</h2></div><ul class="plain">' +
          '<li>Only the Owner can start, change or cancel Treats.</li>' +
          '<li>Cancelling takes effect at the end of the month you’ve paid for.</li>' +
          '<li>Cancelling Treats, or a failed payment, never affects your claim, your café page or your team.</li>' +
          '<li>Payments are handled by Stripe. Cupd. never sees your card number.</li></ul></section>';

        if (S.dev) h += devTools(r);
        el.innerHTML = h;

        /* start: review step, then Checkout */
        U.$$('[data-start]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var l = r.locations.filter(function (x) { return x.id === btn.getAttribute('data-start'); })[0];
            U.dialog({
              title: 'Start Cupd. Treats at ' + l.name,
              html: '<dl class="review"><dt>Location</dt><dd>' + U.esc(l.name) + '<br><span class="muted">' + U.esc(l.address || '') + '</span></dd><dt>Price</dt><dd>' + price + ' a month, billed monthly</dd><dt>Starts</dt><dd>As soon as your payment is confirmed</dd><dt>Cancel</dt><dd>Any time, from this page. It stops at the end of the paid month.</dd></dl>' +
                '<p class="note">You’ll enter your card on Stripe’s secure checkout page' + (live ? '' : ' (simulated in this preview: no real payment)') + '. Your café page stays free whatever you decide.</p>',
              buttons: [{ label: 'Not now', value: '', ghost: true }, { label: 'Continue to secure checkout', value: 'go' }],
            }).then(function (v) {
              if (v !== 'go') return;
              U.busy(btn, true);
              S.createCheckout(l.id).then(function (x) {
                U.busy(btn, false);
                if (!x.ok) return U.toast(S.message(x.code));
                location.href = x.url;
              });
            });
          });
        });
        U.$$('[data-manage]', el).forEach(function (btn) { btn.addEventListener('click', function () { manage(r); }); });

        /* poll until the webhook has confirmed */
        if (ret === 'success' && sess) {
          var tries = 0;
          var poll = function () {
            S.checkoutStatus(sess).then(function (x) {
              var box = U.$('#bl-confirm'); if (!box) return;
              if (x.ok && x.status === 'active') {
                if (confirmed !== sess) { confirmed = sess; return ctx.render(); }   // redraw the list with Treats on
                box.className = 'banner banner-good';
                box.innerHTML = '<p><strong>Treats is on at ' + U.esc(x.location_name) + '.</strong> Payment confirmed by Stripe. Next, set up your reward.</p><p><a class="btn btn-sm" href="/business/app/programme/">Set up your reward</a> <a class="link-btn" href="/business/app/billing/">Done</a></p>';
                return;
              }
              if (x.ok && (x.status === 'expired' || x.status === 'open')) {
                box.className = 'banner banner-bad';
                box.innerHTML = '<p><strong>We didn’t receive a payment.</strong> Nothing was charged. Try again from the list below.</p>';
                return;
              }
              if (++tries > 20) { box.innerHTML = '<p><strong>Still confirming.</strong> This can take a minute. We’ll switch Treats on as soon as Stripe confirms; you can leave this page.</p>'; return; }
              setTimeout(poll, 1500);
            });
          };
          poll();
        }
        wireDev(r);
      });

      /* Stripe Customer Portal stand-in */
      function manage(r) {
        S.openPortal(b.id).then(function (x) {
          if (!x.ok) return U.toast(S.message(x.code));
          if (x.url) { location.href = x.url; return; }
          var subs = r.locations.filter(function (l) { return l.subscription && ['active', 'trialing', 'past_due'].indexOf(l.status) !== -1; });
          U.dialog({
            title: 'Manage billing',
            html: '<p class="ap-test">Simulated Stripe Customer Portal</p>' + subs.map(function (l) {
              return '<div class="portal-row"><b>' + U.esc(l.name) + '</b><span>' + (l.subscription.cancel_at_period_end ? 'Ends ' + U.date(l.subscription.current_period_end) : 'Renews ' + U.date(l.subscription.current_period_end)) + '</span>' +
                '<button type="button" class="btn btn-ghost btn-sm" data-cancel="' + U.esc(l.id) + '" data-on="' + (l.subscription.cancel_at_period_end ? '0' : '1') + '">' + (l.subscription.cancel_at_period_end ? 'Keep Treats' : 'Cancel Treats') + '</button></div>';
            }).join('') + '<div class="portal-row"><b>Card</b><span>' + U.esc(r.payment_method || '—') + '</span><button type="button" class="btn btn-ghost btn-sm" data-card>Update card</button></div>' +
              '<p class="note">In the live service this opens Stripe’s own page, where you can also download invoices.</p>',
            buttons: [{ label: 'Back to Cupd.', value: '' }],
            onOpen: function (d) {
              U.$$('[data-cancel]', d).forEach(function (c) {
                c.addEventListener('click', function () {
                  var on = c.getAttribute('data-on') === '1';
                  if (on && !window.confirm('Cancel Treats at the end of the paid month? Your café page and team are not affected.')) return;
                  S.setCancel(c.getAttribute('data-cancel'), on).then(function (x) { if (!x.ok) return U.toast(S.message(x.code)); d.close(); U.toast(on ? 'Treats will end at the end of the paid month.' : 'Treats will carry on.'); ctx.render(); });
                });
              });
              var card = U.$('[data-card]', d);
              card.addEventListener('click', function () { S.updateCard(b.id).then(function () { d.close(); U.toast('Card updated.'); ctx.render(); }); });
            },
          });
        });
      }

      function devTools(r) {
        return '<details class="devtools"><summary>Preview tools: try other billing situations</summary><div class="devtools-body">' + r.locations.map(function (l) {
          return '<p><b>' + U.esc(l.name) + '</b> ' +
            '<button type="button" class="link-btn" data-dev="setPastDue" data-l="' + l.id + '">payment fails</button> · ' +
            '<button type="button" class="link-btn" data-dev="restoreSubscription" data-l="' + l.id + '">payment recovers</button> · ' +
            '<button type="button" class="link-btn" data-dev="expireSubscription" data-l="' + l.id + '">subscription ends</button> · ' +
            '<button type="button" class="link-btn" data-dev="refund" data-l="' + l.id + '">refund issued</button></p>';
        }).join('') + '<p class="muted">These stand in for Stripe webhook events. They only change this preview.</p></div></details>';
      }
      function wireDev() {
        U.$$('[data-dev]', el).forEach(function (x) {
          x.addEventListener('click', function () { S.dev[x.getAttribute('data-dev')](x.getAttribute('data-l')).then(function () { U.toast('Simulated.'); ctx.render(); }); });
        });
      }
    },
  });
})();
