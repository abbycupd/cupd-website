/* A stand-in for the Stripe Customer Portal, for the preview only. With
   the real backend, treats-portal returns a billing.stripe.com URL and
   this page is never used. Returns to /business/app/billing/?portal=return. */
(function () {
  'use strict';
  var S = window.CupdBizService;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function day(iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function start() {
    var main = document.querySelector('main');
    if (S.mode === 'supabase' || S.mode === 'unavailable') { main.innerHTML = '<p>This page is only used in the preview.</p>'; return; }
    var bid = new URLSearchParams(location.search).get('business_id') || '';
    var back = '/business/app/billing/?portal=return&business_id=' + encodeURIComponent(bid);
    S.ready().then(function () { return Promise.all([S.me(), S.treatsStatus(bid), S.treatsPlan()]); }).then(function (r) {
      document.body.className = 'co-body';
      main.className = 'co';
      var me = r[0], st = r[1], plan = r[2];
      var cafe = me.ok ? me.businesses.filter(function (b) { return b.id === bid; })[0] : null;
      if (!cafe || !st.ok || cafe.permissions.indexOf('billing.manage') === -1) { main.innerHTML = '<div class="co-card"><h1>Not available</h1><p>Only owners of this café can manage its billing.</p><a class="co-back" href="/business/app/billing/">← Back to billing</a></div>'; return; }
      var price = new Intl.NumberFormat('en-GB', { style: 'currency', currency: plan.currency }).format(plan.price_minor / 100);
      var on = st.state === 'active' || st.state === 'past_due';
      main.innerHTML =
        '<p class="co-sim">' + (S.demo ? 'Demo · fictional café · no payment is taken' : 'Simulated Stripe Customer Portal · test mode') + '</p>' +
        '<div class="co-grid"><section class="co-sum"><a class="co-back" href="' + esc(back) + '">← Return to Cupd.</a>' +
          '<p class="co-k">' + esc(cafe.name) + '</p><p class="co-small">Manage your Cupd. Treats subscription.</p></section>' +
        '<section class="co-pay portal">' +
          '<h2>Current plan</h2>' +
          (on ? '<p><b>Cupd. Treats</b> · ' + esc(price) + ' per month</p><p class="co-small">' + (st.cancel_at_period_end ? 'Cancels on ' + day(st.current_period_end) : 'Renews on ' + day(st.current_period_end)) + '</p>' +
            '<button class="co-btn co-btn-ghost" type="button" id="pt-cancel">' + (st.cancel_at_period_end ? 'Don’t cancel' : 'Cancel plan') + '</button>'
            : '<p>No active plan.</p>') +
          '<h2>Payment method</h2><p>' + esc(st.card || 'None') + '</p>' + (st.state === 'past_due' ? '<p class="co-err">The last payment failed.</p>' : '') +
          (on ? '<button class="co-btn co-btn-ghost" type="button" id="pt-card">Update payment method</button>' : '') +
          '<h2>Invoices</h2><p class="co-small">Stripe lists and emails your invoices here. None are created in this preview.</p>' +
          '<div id="pt-msg" role="status" aria-live="polite"></div>' +
        '</section></div>';
      var msg = document.getElementById('pt-msg');
      var c = document.getElementById('pt-cancel');
      if (c) c.addEventListener('click', function () {
        var cancel = !st.cancel_at_period_end;
        if (cancel && !window.confirm('Cancel Cupd. Treats at the end of the billing period? Your café profile and team are not affected.')) return;
        S.portalSetCancel(bid, cancel).then(function (x) { if (!x.ok) { msg.textContent = S.message(x.code); return; } location.href = back; });
      });
      var cd = document.getElementById('pt-card');
      if (cd) cd.addEventListener('click', function () { S.portalUpdateCard(bid).then(function (x) { if (!x.ok) { msg.textContent = S.message(x.code); return; } msg.textContent = 'Card updated to Mastercard ending 4444 (test).'; setTimeout(function () { location.href = back; }, 900); }); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
