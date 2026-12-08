/* Subscription: plan, status, locations covered, invoices. Payments are
   simulated (Stripe TEST mode only when it is wired); entitlements come
   from the backend, never from this page. Partner Plus is shown but can't
   be bought. How Cupd. Business is purchased is not settled yet. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var PLANS = (window.CUPD_BUSINESS || {}).pricing.plans;
  var LINES = {
    founding_partner: ['Everything in Standard', '30-day free trial, no setup fee', '£9.99 per location for 12 paid months, then £19.99', 'First 20 participating locations only'],
    standard_partner: ['Digital loyalty on the universal Cupd. Treats Card', 'Apple Wallet and Google Wallet (in development)', 'Custom rewards, staff accounts and QR scanning', 'Basic analytics'],
    partner_plus: ['Everything in Standard', 'Café-branded passes and deeper insights', 'Proposed. Not available yet'],
  };

  App.page({
    id: 'subscription', title: 'subscription', perm: 'subscription', locationPicker: false,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.subscription(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var n = r.locations.length;
        return S.availability('founding_partner', n).then(function (av) {
          var s = r.subscription, live = s && r.status !== 'canceled' && r.status !== 'none';
          var h = '<p class="dev-note"><strong>Test mode.</strong> No real payments are taken. Checkout and the billing portal are simulated here; when payments are connected they use Stripe in test mode only. How Cupd. Business will be bought (website or app) is still being settled.</p>';
          if (live) h += current(s, r, n); else h += '<div class="banner"><p><strong>No active plan.</strong> Claiming your café gives you a free profile on Cupd. Treats needs a plan for each location.</p></div>';
          if (r.status === 'past_due') h += '<div class="banner"><p><strong>The last payment failed.</strong> Loyalty keeps working while you update the card.</p><button type="button" class="btn" id="sb-fix">update card</button></div>';
          if (!live) h += choose(av, n);
          h += '<section class="blk"><div class="blk-head"><h2>locations</h2><p>A plan covers each participating location.</p></div><dl class="facts">' +
            r.locations.map(function (l) { return '<dt>' + U.esc(l.name) + '</dt><dd>' + (l.entitled ? '<span class="status">loyalty active</span>' : '<span class="status status-off">not covered</span>') + '</dd>'; }).join('') + '</dl></section>';
          h += '<section class="blk"><div class="blk-head"><h2>invoices</h2><p>' + (S.mode === 'fixtures' ? 'Fictional development invoices.' : 'From the payment provider.') + '</p></div>' +
            '<div class="tbl-wrap"><table class="tbl tbl-stack"><thead><tr><th>invoice</th><th>date</th><th>locations</th><th class="num">amount</th><th>status</th></tr></thead><tbody>' +
            (r.invoices.length ? r.invoices.map(function (i) {
              return '<tr><td class="pri">' + U.esc(i.number) + '</td><td data-l="">' + U.esc(U.date(i.date)) + '</td><td data-l="locations">' + i.quantity + '</td><td class="num" data-l="">' + U.money(i.amount) + '</td><td>' + (i.status === 'paid' ? '<span class="status">paid</span>' : '<span class="status status-bad">' + U.esc(i.status) + '</span>') + '</td></tr>';
            }).join('') : '<tr><td colspan="5" class="tbl-empty">No invoices yet. During a free trial there’s nothing to pay.</td></tr>') + '</tbody></table></div></section>';
          if (S.dev) h += devTools();
          el.innerHTML = h;
          wire(s, av, n);
        });
      });

      function current(s, r, n) {
        var p = PLANS[s.plan_code] || {};
        var lines = [];
        if (r.status === 'trialing' && s.trial_end) lines.push('Free trial until ' + U.date(s.trial_end) + '. Nothing is charged before then.');
        if (s.offer_ends) lines.push('Founding rate until ' + U.date(s.offer_ends) + ', then ' + U.money(PLANS.standard_partner.amount) + ' per location a month as Standard Partner.');
        if (s.cancel_at_period_end) lines.push('Set to end on ' + U.date(s.current_period_end) + '. Loyalty stops then; customers keep their stamps.');
        else lines.push((r.status === 'trialing' ? 'First payment ' : 'Renews ') + U.date(s.current_period_end) + '.');
        lines.push('Card: ' + (s.payment_method || 'none'));
        return '<section class="blk"><div class="blk-head"><h2>your plan</h2>' + U.statusPill(r.status) + '</div>' +
          '<div class="plan-card"><div class="plan-card-top"><div><h3>' + U.esc(U.planName(s.plan_code)) + '</h3><p class="muted">' + U.plural(s.quantity, 'location') + '</p></div>' +
          '<div class="plan-price">' + U.money(p.amount * s.quantity) + '<small> a month · ' + U.money(p.amount) + ' × ' + s.quantity + '</small></div></div>' +
          '<ul class="plan-lines">' + lines.map(function (x) { return '<li>' + U.esc(x) + '</li>'; }).join('') + '</ul>' +
          '<div class="toolbar"><button type="button" class="btn btn-ghost btn-small" id="sb-portal">manage card</button>' +
          (s.cancel_at_period_end ? '<button type="button" class="btn btn-small" id="sb-keep">keep my plan</button>' : '<button type="button" class="btn btn-ghost btn-small" id="sb-cancel">cancel at end of period</button>') +
          '</div></div></section>';
      }

      function choose(av, n) {
        var fpLeft = av.ok ? av.remaining : null;
        var fpOk = av.ok && av.purchasable;
        var fpMsg = !av.ok ? 'Availability couldn’t be checked.' : fpLeft === 0 ? 'All 20 founding places are taken.' :
          !fpOk ? 'Only ' + U.plural(fpLeft, 'place') + ' left, and you have ' + U.plural(n, 'location') + ' to enrol. Every location needs its own place, so Founding Partner isn’t available for this business.' :
          U.plural(fpLeft, 'place') + ' left of 20. Your ' + U.plural(n, 'location') + ' would use ' + n + '.';
        var opt = function (code, cta, note) {
          var p = PLANS[code], soon = p.status === 'coming_soon';
          return '<div class="plan-opt' + (soon ? ' soon' : '') + '"><h4>' + U.esc(U.planName(code)) + (soon ? ' <span class="status status-off">proposed</span>' : '') + '</h4>' +
            '<div class="p">' + U.money(p.amount) + '<small class="muted"> /location/month</small></div><ul class="plan-lines">' + LINES[code].map(function (l) { return '<li>' + U.esc(l) + '</li>'; }).join('') + '</ul>' +
            (note ? '<p class="note">' + U.esc(note) + '</p>' : '') + cta + '</div>';
        };
        return '<section class="blk"><div class="blk-head"><h2>choose a plan</h2><p>' + U.plural(n, 'location') + ' would be covered.</p></div><div class="plans-cmp">' +
          opt('founding_partner', fpOk ? '<button type="button" class="btn" data-buy="founding_partner">start free trial</button>' : '<button type="button" class="btn" disabled>not available</button>', fpMsg) +
          opt('standard_partner', '<button type="button" class="btn btn-ghost" data-buy="standard_partner">start Standard</button>') +
          opt('partner_plus', '<p class="muted">Not available to buy. We’ll tell partners when it is.</p>') +
          '</div></section>';
      }

      function devTools() {
        return '<section class="blk"><div class="blk-head"><h2>development controls</h2><p>Fixtures only. They change fictional data in this browser and the local dev server.</p></div><div class="toolbar">' +
          '<button type="button" class="btn btn-ghost btn-small" data-dev="past_due">simulate failed payment</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-dev="expire">simulate subscription ended</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-dev="restore">restore subscription</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-dev="fp19">founding places: 19 of 20 used</button>' +
          '<button type="button" class="btn btn-ghost btn-small" data-dev="fp6">founding places: 6 of 20 used</button></div></section>';
      }

      function wire(s, av, n) {
        U.$$('[data-buy]', el).forEach(function (x) { x.addEventListener('click', function () { checkout(x.getAttribute('data-buy'), n); }); });
        var c = U.$('#sb-cancel'); if (c) c.addEventListener('click', function () {
          U.dialog({ title: 'cancel at end of period?', html: '<p>Loyalty keeps working until ' + U.esc(U.date(s.current_period_end)) + '. After that, staff can’t scan, and customers keep the stamps they’ve collected.</p>' + (s.plan_code === 'founding_partner' ? '<p><strong>Your founding rate ends with it.</strong> If you come back later, current prices apply.</p>' : ''),
            buttons: [{ label: 'keep plan', value: '', ghost: true }, { label: 'cancel at end of period', value: 'go', danger: true }] })
            .then(function (v) { if (v === 'go') S.setCancel(b.id, true).then(done('Your plan will end on ' + U.date(s.current_period_end) + '.')); });
        });
        var k = U.$('#sb-keep'); if (k) k.addEventListener('click', function () { S.setCancel(b.id, false).then(done('Your plan will continue.')); });
        var fix = U.$('#sb-fix'), portal = U.$('#sb-portal');
        [fix, portal].forEach(function (btn) {
          if (!btn) return;
          btn.addEventListener('click', function () {
            U.dialog({ title: 'billing portal (simulated)', html: '<p>In the real product this opens the payment provider’s secure billing page, where the card is entered. Cupd. never sees card numbers.</p><p class="muted">Development: continuing marks the card as updated with a Stripe test card.</p>',
              buttons: [{ label: 'cancel', value: '', ghost: true }, { label: 'use test card 4242', value: 'go' }] })
              .then(function (v) { if (v === 'go') S.simulateCardFix(b.id).then(done('Card updated (test).')); });
          });
        });
        U.$$('[data-dev]', el).forEach(function (x) {
          x.addEventListener('click', function () {
            var a = x.getAttribute('data-dev'), d = S.dev;
            var p = a === 'past_due' ? d.setPastDue(b.id) : a === 'expire' ? d.expireSubscription(b.id) : a === 'restore' ? d.restoreSubscription(b.id) : d.setFoundingUsed(a === 'fp19' ? 19 : 6);
            p.then(function () { ctx.render(); });
          });
        });
      }

      function checkout(code, n) {
        var p = PLANS[code];
        S.availability(code, n).then(function (av) {
          if (!av.ok || !av.purchasable) { U.toast('This plan isn’t available for ' + U.plural(n, 'location') + ' right now.'); ctx.render(); return; }
          U.dialog({
            title: 'start ' + U.planName(code),
            html: '<dl class="facts"><dt>locations</dt><dd>' + n + '</dd><dt>price</dt><dd>' + U.money(p.amount) + ' × ' + n + ' = ' + U.money(p.amount * n) + ' a month</dd>' +
              (p.trial_days ? '<dt>free trial</dt><dd>' + p.trial_days + ' days, then ' + p.intro_paid_months + ' months at this rate, then ' + U.money(PLANS.standard_partner.amount) + '</dd>' : '') + '<dt>setup fee</dt><dd>none</dd></dl>' +
              '<p class="dev-note">Simulated. In the real product this step opens Stripe Checkout in test mode, and the plan only starts when Stripe confirms it to the backend. No card details are entered here.</p>',
            buttons: [{ label: 'cancel', value: '', ghost: true }, { label: 'simulate test checkout', value: 'go' }],
          }).then(function (v) {
            if (v !== 'go') return;
            S.simulateCheckout(b.id, code).then(function (x) {
              if (!x.ok) { U.toast(x.code === 'not_purchasable' ? 'Someone took the last founding place first. Founding Partner isn’t available now.' : S.message(x.code)); ctx.render(); return; }
              U.toast(U.planName(code) + ' started (simulated).'); setTimeout(function () { location.reload(); }, 600);
            });
          });
        });
      }

      function done(msg) { return function (x) { if (!x.ok) return U.toast(S.message(x.code)); U.toast(msg); setTimeout(function () { location.reload(); }, 500); }; }
    },
  });
})();
