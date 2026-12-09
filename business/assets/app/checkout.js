/* A stand-in for Stripe Checkout, for the preview and the demo only.
   With the real backend, treats-checkout returns a checkout.stripe.com URL
   and this page is never used. It accepts Stripe's public test card
   numbers and nothing else, and it never contacts Stripe. */
(function () {
  'use strict';
  var S = window.CupdBizService;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var demoPay = '<p class="co-k">Demo checkout</p>' +
    '<p class="co-small">This is a demonstration. There’s nothing to pay and no card details are asked for. When Cupd. Treats opens, payment will be taken securely by Stripe.</p>' +
    '<div id="co-err" role="alert"></div><button class="co-btn" type="submit">Complete demo subscription</button>';
  function realPay(r) {
    return (
            '<label>Email<input type="email" value="' + esc(r.email) + '" readonly></label>' +
            '<label>Card number<input id="co-card" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242" maxlength="23"></label>' +
            '<div class="co-row"><label>Expiry<input inputmode="numeric" placeholder="12 / 34" value="12 / 34"></label><label>CVC<input inputmode="numeric" placeholder="123" value="123"></label></div>' +
            '<label>Name on card<input autocomplete="off" value=""></label>' +
            '<div id="co-err" role="alert"></div>' +
            '<button class="co-btn" type="submit">Subscribe</button>' +
            '<p class="co-small">Test cards: <button type="button" data-fill="4242424242424242">4242… pays</button> · <button type="button" data-fill="4000000000000002">…0002 is declined</button> · <button type="button" data-fill="4000000000009995">…9995 has insufficient funds</button></p>'
    );
  }
  function start() {
    var main = document.querySelector('main');
    if (S.mode === 'supabase' || S.mode === 'unavailable') { main.innerHTML = '<p>This page is only used in the preview.</p>'; return; }
    var id = new URLSearchParams(location.search).get('session') || '';
    S.ready().then(function () { return S.checkoutSession(id); }).then(function (r) {
      document.body.className = 'co-body';
      if (!r.ok || r.status !== 'open') {
        main.className = 'co';
        main.innerHTML = '<div class="co-card"><h1>This checkout has ended</h1><p>' + esc(r.ok ? 'It was completed or it expired.' : S.message(r.code)) + '</p><a class="co-back" href="/business/app/billing/">← Back to billing</a></div>';
        return;
      }
      main.className = 'co';
      var amt = new Intl.NumberFormat('en-GB', { style: 'currency', currency: r.currency || 'GBP' }).format(r.amount / 100);
      main.innerHTML =
        '<p class="co-sim">' + (S.demo ? 'Demo · fictional café · no payment is taken' : 'Simulated Stripe Checkout · test mode · no real payment') + '</p>' +
        '<div class="co-grid">' +
          '<section class="co-sum"><a class="co-back" href="' + esc(r.cancel_url) + '">← Cupd.</a>' +
            '<p class="co-k">Subscribe to Cupd. Treats</p><p class="co-price">' + esc(amt) + ' <span>per month</span></p>' +
            '<dl><dt>Cupd. Treats · ' + esc(r.cafe_name) + '</dt><dd>' + esc(amt) + '</dd><dt>Billed monthly</dt><dd></dd></dl>' +
            '<p class="co-small">' + esc(r.cafe_name) + ' · ' + esc(r.address) + '</p></section>' +
          '<section class="co-pay"><form id="co-form" novalidate>' + (S.demo ? demoPay : realPay(r)) +
          '</form></section>' +
        '</div>';
      var card = document.getElementById('co-card') || { value: '4242424242424242', focus: function () {}, addEventListener: function () {} }, err = document.getElementById('co-err'), btn = document.querySelector('.co-btn');
      card.addEventListener('input', function () { card.value = card.value.replace(/\D/g, '').slice(0, 16).replace(/(\d{4})(?=\d)/g, '$1 '); });
      Array.prototype.forEach.call(document.querySelectorAll('[data-fill]'), function (b) {
        b.addEventListener('click', function () { card.value = b.getAttribute('data-fill').replace(/(\d{4})(?=\d)/g, '$1 '); card.focus(); });
      });
      document.getElementById('co-form').addEventListener('submit', function (e) {
        e.preventDefault();
        err.textContent = ''; btn.disabled = true; btn.textContent = 'Processing…';
        S.payCheckout(id, card.value).then(function (x) {
          if (!x.ok) { btn.disabled = false; btn.textContent = 'Subscribe'; err.textContent = S.message(x.code); return; }
          btn.textContent = '✓ Paid'; location.href = x.redirect;
        });
      });
      card.focus();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
