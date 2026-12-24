/* Billing (Owners only, contract §11). One Cupd. Treats subscription per
   café. Start → review → Stripe Checkout → back here → "Confirming" until
   the verified webhook has switched Treats on. Coming back from Checkout
   never switches anything on by itself. Card, invoices and cancelling are
   in Stripe's Customer Portal (simulated in the preview).
   Ending Treats never touches the free café profile or the team.

   Payment states (Dec 2026, after the first sandbox payment, when the
   webhook was delayed and the old page wrongly said nothing was charged):
   - Only a verified webhook says Treats is on. Until then the page says
     "confirming", never "failed" or "not charged": it can't know.
   - business_treats_status.confirming (a completed Checkout, 30 minutes)
     and .checkout_pending (an open Checkout, 70 minutes) both hold the
     café in "confirming" with no Start button.
   - This browser also remembers a successful return from Checkout for 24
     hours, so a webhook later than the server's windows still can't put a
     Start button (and a second payment) in front of the owner.
   - "Check again" only reads the status. It never creates a Checkout. The
     treats-checkout function also reuses an open session and refuses a café
     that already has a subscription (409 already_subscribed). */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var STATE = {
    active: ['On', 'status-good'], past_due: ['Payment problem', 'status-bad'], honour: ['Ended · rewards only', 'status-warn'],
    paused: ['Ended', 'status-off'], none: ['Off', 'status-off'],
  };
  var RETURN_KEY = 'cupd-treats-returned:', RETURN_MS = 24 * 3600 * 1000;
  function returned(id) { try { var t = +localStorage.getItem(RETURN_KEY + id); return t && Date.now() - t < RETURN_MS ? t : 0; } catch (e) { return 0; } }
  function markReturned(id) { try { if (!returned(id)) localStorage.setItem(RETURN_KEY + id, String(Date.now())); } catch (e) {} }
  function clearReturned(id) { try { localStorage.removeItem(RETURN_KEY + id); } catch (e) {} }
  function isLive(s) { return s.state === 'active' || s.state === 'past_due'; }

  App.page({
    id: 'billing', title: 'Billing', perm: 'billing.view',
    render: function (ctx, el) {
      var S = ctx.S, cfg = (window.CUPD_BUSINESS || {}).billing || {};
      var qs = new URLSearchParams(location.search), retBiz = qs.get('business_id');
      var live = S.mode === 'supabase', canBuy = !live || cfg.checkoutEnabled;
      var mail = U.esc((window.CUPD_BUSINESS || {}).contactEmail || 'support@cupd.co.uk');
      var cafes = ctx.me.businesses.filter(function (x) { return x.permissions.indexOf('billing.view') !== -1; });
      cafes.sort(function (a, c) { return (a.id === ctx.business.id ? -1 : 0) - (c.id === ctx.business.id ? -1 : 0); });
      var retCafe = cafes.filter(function (c) { return c.id === retBiz; })[0];
      if (qs.get('checkout') === 'success' && retCafe) markReturned(retCafe.id);
      if (qs.get('checkout') === 'cancelled' && retCafe) clearReturned(retCafe.id);

      return Promise.all([S.treatsPlan()].concat(cafes.map(function (c) { return S.treatsStatus(c.id); }))).then(function (all) {
        var plan = all[0];
        if (!plan.ok) return U.error(el, plan, ctx.render);
        var price = U.money2(plan.price_minor, plan.currency);
        var rows = cafes.map(function (c, i) {
          var st = all[i + 1].ok ? all[i + 1] : { state: 'none', unknown: true };
          if (isLive(st)) clearReturned(c.id);
          return { cafe: c, st: st, waiting: waiting(c, st) };
        });
        var h = '';

        if (qs.get('checkout') === 'success' && retCafe) {
          var r0 = rows.filter(function (x) { return x.cafe.id === retCafe.id; })[0];
          h += isLive(r0.st) ? confirmedBanner(retCafe) : confirmingBanner(retCafe, 0);
        }
        if (qs.get('checkout') === 'cancelled') h += '<section class="banner banner-plain" role="status"><p><strong>Checkout cancelled.</strong> Nothing was charged. You can start again whenever you like.</p></section>';
        if (qs.get('portal') === 'return' && retCafe) h += '<section class="banner banner-good" role="status"><p><strong>Back from Stripe.</strong> Any changes you made for ' + U.esc(retCafe.name) + ' are shown below.</p></section>';
        if (!canBuy) h += '<section class="banner banner-plain"><p><strong>Cupd. Treats sign-up isn’t open yet.</strong> Your café profile is free and fully yours in the meantime.</p></section>';
        h += '<p class="ap-test">Test mode · no real payments' + (live ? '' : ' · Stripe is simulated in this preview') + '</p>';

        h += '<section class="blk"><div class="blk-head"><h2>Cupd. Treats</h2><p>' + U.esc(price) + ' a month for each café. No trial, no set-up fee, cancel any time.</p></div>' +
          '<ul class="bl-locs">' + rows.map(function (x) {
            var c = x.cafe, s = x.st, st = STATE[s.state] || [s.state, ''], detail = '', action = '', manage = c.permissions.indexOf('billing.manage') !== -1;
            if (s.unknown) {
              st = ['Couldn’t load', 'status-off']; detail = 'We couldn’t read the billing status for this café just now. Nothing has changed.';
              action = '<button type="button" class="btn btn-ghost btn-sm" data-recheck="' + U.esc(c.id) + '">Check again</button>';
            } else if (x.waiting) {
              st = ['Confirming', 'status-warn'];
              detail = 'Payment sent to Stripe. Treats switches on as soon as Stripe confirms it, usually within a minute. Please don’t pay again.';
              action = '<button type="button" class="btn btn-ghost btn-sm" data-recheck="' + U.esc(c.id) + '">Check again</button>';
            } else if (s.checkout_pending && canBuy && manage) {
              /* An open Checkout: continuing reuses the same Stripe session (treats-checkout returns it), so it can't charge twice. */
              st = ['Checkout open', 'status-warn'];
              detail = 'You started a checkout for this café. Continue it, or it closes by itself within an hour. If you’ve already paid, Treats switches on once Stripe confirms.';
              action = '<button type="button" class="btn btn-sm" data-start="' + U.esc(c.id) + '" data-continue>Continue checkout</button> <button type="button" class="btn btn-ghost btn-sm" data-recheck="' + U.esc(c.id) + '">Check again</button>';
            } else if (s.state === 'pilot' || s.source === 'pilot') {
              // Private pilot entitlement (treats_entitlements, source 'pilot'): no Stripe subscription, nothing to manage or pay.
              st = ['Private pilot · no payment', 'status-good']; detail = 'Treats is on for this café as part of the private pilot. There’s nothing to pay or manage.';
            } else if (s.state === 'active' && s.cancel_at_period_end) {
              st = ['On · ending', 'status-warn'];
              detail = 'Cancelled. Ends on ' + U.date(s.current_period_end) + ' and won’t renew; Treats stays on until then. Customers can then redeem rewards they’ve earned for 30 days. You can resume in Stripe before then.';
              action = '<button type="button" class="btn btn-ghost btn-sm" data-portal="' + U.esc(c.id) + '">Resume or manage</button>';
            } else if (s.state === 'active') {
              detail = (s.current_period_end ? 'Renews on ' + U.date(s.current_period_end) + ' · ' : '') + price + ' a month' + (s.card ? ' · ' + s.card : '');
              action = '<button type="button" class="btn btn-ghost btn-sm" data-portal="' + U.esc(c.id) + '">Manage subscription</button>';
            } else if (s.state === 'past_due') {
              detail = 'Stripe couldn’t take the last payment' + (s.current_period_end ? ' due ' + U.date(s.current_period_end) : '') + ' and will try again. Stamps keep working meanwhile. Update the card to keep Treats on.';
              action = '<button type="button" class="btn btn-sm" data-portal="' + U.esc(c.id) + '">Update card</button>';
            } else {
              detail = s.state === 'honour' ? 'Ended on ' + U.date(s.treats_end) + '. Customers can redeem rewards they’ve already earned until ' + U.date(s.honour_until) + '. No new stamps or members.'
                : s.state === 'paused' ? 'Ended. Customers’ stamps are kept for 24 months, so they’re still there if you restart.'
                : 'Not started. Add a digital stamp card for your regulars.';
              if (s.billing_available === false) detail += ' Sign-up isn’t open for this café yet.';
              action = canBuy && s.billing_available !== false ? '<button type="button" class="btn btn-sm" data-start="' + U.esc(c.id) + '">' + (s.state === 'none' ? 'Start Treats' : 'Restart Treats') + '</button>' : '';
            }
            if (!manage && !s.unknown && !x.waiting) action = '';
            return '<li data-cafe="' + U.esc(c.id) + '"><div><b>' + U.esc(c.name) + '</b><span class="muted">' + U.esc(c.cafe_address || '') + '</span></div>' +
              '<div><span class="status ' + st[1] + '">' + st[0] + '</span><p>' + U.esc(detail) + '</p></div><div class="bl-act">' + action + '</div></li>';
          }).join('') + '</ul></section>';

        var paying = rows.filter(function (x) { return x.st.source !== 'pilot' && x.st.state !== 'pilot' && ['active', 'past_due', 'honour', 'paused'].indexOf(x.st.state) !== -1 && x.cafe.permissions.indexOf('billing.manage') !== -1; });
        if (paying.length) h += '<section class="blk" id="bl-history"><div class="blk-head"><h2>Billing history</h2><p>Invoices and receipts are kept in Stripe’s secure Customer Portal.</p></div><ul class="plain">' +
          paying.map(function (x) { return '<li>' + U.esc(x.cafe.name) + ' <button type="button" class="btn btn-ghost btn-sm" data-portal="' + U.esc(x.cafe.id) + '">View invoices</button></li>'; }).join('') + '</ul></section>';

        h += '<section class="blk"><div class="blk-head"><h2>Good to know</h2></div><ul class="plain">' +
          '<li>Your café profile, insights and team are free, with or without Treats.</li>' +
          '<li>Each café has its own subscription. Only owners can start, change or cancel it.</li>' +
          '<li>Cancelling takes effect at the end of the month you’ve paid for. After that, customers have 30 days to redeem rewards they’ve earned.</li>' +
          '<li>Customers’ stamps are kept for 24 months after Treats ends, with 30 days’ notice before any expire.</li>' +
          '<li>Invoices, card details and cancelling are in Stripe’s secure Customer Portal. Cupd. never sees your card number.</li>' +
          '<li>Paid but Treats isn’t on after 10 minutes? <a href="mailto:' + mail + '?subject=Cupd.%20Treats%20payment">Email us</a> with your café’s name. Please don’t pay again.</li></ul></section>';
        if (S.dev) h += devTools(rows);
        el.innerHTML = h;

        U.$$('[data-start]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            var c = cafes.filter(function (x) { return x.id === btn.getAttribute('data-start'); })[0];
            (btn.hasAttribute('data-continue') ? Promise.resolve('go') : U.dialog({
              title: 'Start Cupd. Treats at ' + c.name,
              html: '<dl class="review"><dt>Café</dt><dd>' + U.esc(c.name) + '<br><span class="muted">' + U.esc(c.cafe_address || '') + '</span></dd><dt>Price</dt><dd>' + U.esc(price) + ' a month, billed monthly</dd><dt>Starts</dt><dd>As soon as Stripe confirms your payment</dd><dt>Cancel</dt><dd>Any time. It stops at the end of the paid month.</dd></dl>' +
                '<p class="note">You’ll enter your card on Stripe’s secure checkout page' + (live ? '' : ' (simulated in this preview: no real payment)') + '. Your café profile stays free whatever you decide.</p>',
              buttons: [{ label: 'Not now', value: '', ghost: true }, { label: 'Continue to secure checkout', value: 'go' }],
            })).then(function (v) {
              if (v !== 'go') return;
              U.busy(btn, true);
              /* Re-read the status first: another owner, tab or a late webhook may have changed it. */
              S.treatsStatus(c.id).then(function (now) {
                if (now.ok && (isLive(now) || now.confirming)) { U.busy(btn, false); U.toast(isLive(now) ? 'Treats is already on for ' + c.name + '.' : S.message('checkout_confirming')); return ctx.render(); }
                return S.treatsCheckout(c.id).then(function (x) {
                  if (!x.ok) { U.busy(btn, false); U.toast(S.message(x.code)); if (x.code === 'already_subscribed' || x.code === 'checkout_confirming') ctx.render(); return; }
                  location.href = x.url || x.reuse_url;
                });
              });
            });
          });
        });
        U.$$('[data-portal]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            U.busy(btn, true);
            S.treatsPortal(btn.getAttribute('data-portal')).then(function (x) { U.busy(btn, false); if (!x.ok) return U.toast(S.message(x.code)); location.href = x.url; });
          });
        });
        U.$$('[data-recheck]', el).forEach(function (btn) {
          btn.addEventListener('click', function () {
            U.busy(btn, true);
            S.treatsStatus(btn.getAttribute('data-recheck')).then(function (x) {
              U.busy(btn, false);
              if (x.ok && isLive(x)) { U.toast('Stripe has confirmed it. Treats is on.'); return ctx.render(); }
              U.toast(x.ok ? 'No confirmation from Stripe yet. Nothing has changed.' : 'Couldn’t check just now. Try again in a moment.');
            });
          });
        });
        U.$$('[data-dev]', el).forEach(function (x) {
          x.addEventListener('click', function () {
            var fn = x.getAttribute('data-dev'), arg = x.getAttribute('data-b');
            S.dev[fn](fn === 'delayWebhooks' ? arg === 'on' : arg).then(function () { U.toast('Simulated.'); location.replace('/business/app/billing/' + (fn === 'deliverWebhook' ? location.search : '')); });
          });
        });

        /* After Checkout: read business_treats_status until the webhook has
           run. A gentle back-off for about two minutes, then a Check again
           button. Reading never changes anything. */
        if (qs.get('checkout') === 'success' && retCafe && !isLive(rows.filter(function (x) { return x.cafe.id === retCafe.id; })[0].st)) {
          var tries = 0, started = Date.now(), limit = +(window.CUPD_BILLING_POLL_MS || 120000);
          (function poll() {
            if (!U.$('#bl-confirm')) return;
            S.treatsStatus(retCafe.id).then(function (x) {
              var box = U.$('#bl-confirm'); if (!box) return;
              if (x.ok && isLive(x)) { clearReturned(retCafe.id); return ctx.render(); }
              tries++;
              var ms = Date.now() - started;
              if (ms > limit) { box.outerHTML = confirmingBanner(retCafe, 2); wireBannerCheck(); return; }
              if (ms > Math.min(8000, limit / 3)) { var p = U.$('#bl-confirm-msg'); if (p) p.innerHTML = slowText(retCafe); }
              setTimeout(poll, Math.min(1500 * Math.pow(1.4, tries), 10000));
            });
          })();
        }

        function wireBannerCheck() {
          var b = U.$('[data-banner-check]', el); if (!b) return;
          b.addEventListener('click', function () {
            U.busy(b, true);
            S.treatsStatus(retCafe.id).then(function (x) {
              U.busy(b, false);
              if (x.ok && isLive(x)) { clearReturned(retCafe.id); return ctx.render(); }
              U.toast(x.ok ? 'No confirmation from Stripe yet. Nothing has changed.' : 'Couldn’t check just now. Try again in a moment.');
            });
          });
        }
      });

      function waiting(c, s) {
        if (isLive(s) || s.unknown || s.source === 'pilot') return false;
        return !!(s.confirming || returned(c.id));
      }
      function confirmedBanner(c) {
        return '<section class="banner banner-good" id="bl-confirm" role="status"><p><strong>Treats is on at ' + U.esc(c.name) + '.</strong> Stripe confirmed your payment. Next, design your Treats card.</p>' +
          '<p class="banner-actions"><a class="btn btn-sm" href="/business/app/programme/">Design the Treats card</a> <a class="link-btn" href="/business/app/billing/">Done</a></p></section>';
      }
      function slowText(c) {
        return '<strong>Still confirming with Stripe.</strong> This can take a minute or two. You can leave this page: Treats switches on at ' + U.esc(c.name) + ' by itself once Stripe confirms. Please don’t pay again.';
      }
      function confirmingBanner(c, stage) {
        var msg = stage === 2
          ? '<strong>Waiting for Stripe’s confirmation.</strong> Your payment details reached Stripe, but we haven’t had confirmation yet. Treats switches on at ' + U.esc(c.name) + ' by itself when it arrives, even if you close this page. Please don’t pay again. If it isn’t on within 10 minutes, <a href="mailto:' + mail + '?subject=Cupd.%20Treats%20payment">email us</a>.'
          : '<strong>Confirming your payment…</strong> This usually takes a few seconds. Treats switches on at ' + U.esc(c.name) + ' as soon as Stripe confirms it.';
        return '<section class="banner banner-wait" id="bl-confirm" role="status" aria-live="polite"><p id="bl-confirm-msg">' + msg + '</p>' +
          (stage === 2 ? '<p class="banner-actions"><button type="button" class="btn btn-sm" data-banner-check>Check again</button></p>' : '<span class="spin" aria-hidden="true"></span>') + '</section>';
      }

      function devTools(rows) {
        var delayed = S.dev.webhookDelayed && S.dev.webhookDelayed();
        return '<details class="devtools"><summary>Preview tools: try other billing situations</summary><div class="devtools-body">' +
          '<p><b>Stripe webhooks</b> ' + (delayed ? 'are <b>delayed</b>: payments succeed, confirmation doesn’t arrive. <button type="button" class="link-btn" data-dev="delayWebhooks" data-b="off">arrive normally</button>'
            : 'arrive after about 3 seconds. <button type="button" class="link-btn" data-dev="delayWebhooks" data-b="on">delay them</button> (the first sandbox payment)') + '</p>' +
          rows.map(function (x) {
            var id = U.esc(x.cafe.id);
            return '<p><b>' + U.esc(x.cafe.name) + '</b> ' +
              (x.waiting ? '<button type="button" class="link-btn" data-dev="deliverWebhook" data-b="' + id + '">deliver the webhook now</button> · ' : '') +
              '<button type="button" class="link-btn" data-dev="setPastDue" data-b="' + id + '">payment fails</button> · ' +
              '<button type="button" class="link-btn" data-dev="restoreTreats" data-b="' + id + '">back to normal</button> · ' +
              '<button type="button" class="link-btn" data-dev="endTreats" data-b="' + id + '">Treats ends (30 days of rewards only)</button> · ' +
              '<button type="button" class="link-btn" data-dev="pauseTreats" data-b="' + id + '">the 30 days are over</button></p>';
          }).join('') + '<p class="muted">These stand in for Stripe events and the passage of time. They only change this preview.</p></div></details>';
      }
    },
  });
})();
