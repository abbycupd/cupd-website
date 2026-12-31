/* Development codes: real QR codes for the FICTIONAL fixture customers, so
   the scanner can be tried end to end without the consumer app. Only on
   development hosts; the codes use the CUPD:DEV: prefix the real backend
   rejects. */
(function () {
  'use strict';
  var S = window.CupdBizService;
  var list = document.getElementById('dc-list');
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  if (!S.dev) { list.innerHTML = '<p class="dc-lead">Development codes only exist on development hosts.</p>'; return; }

  S.ready().then(function () {
    var customers = S.dev.customers().customers;
    list.innerHTML = customers.map(function (c, i) {
      return '<section class="dc-cust' + (i === 0 ? ' dc-main' : '') + '" data-id="' + esc(c.id) + '">' +
        '<header><h2>' + esc(c.display_name) + '</h2><span>' + esc(c.member_number) + '</span></header>' +
        (i === 0 ? '<ul class="dc-bal" data-bal></ul>' : '') +
        '<div class="dc-codes">' +
        '<figure><div class="dc-qr" data-app></div><figcaption>Cupd. app code<span data-left></span></figcaption></figure>' +
        '<figure><div class="dc-qr dc-wallet" data-wallet></div><figcaption>Treats Card (Wallet)<span>static · stamps; redeems only with phone approval</span></figcaption></figure>' +
        '<figure><div class="dc-qr" data-uni></div><figcaption>Cupd. code (universal)<span data-uni-text></span></figcaption></figure>' +
        '</div><p class="dc-manual">or type <strong data-manual></strong><span class="muted"> (same code, single use)</span></p></section>';
    }).join('');
    customers.forEach(function (c) {
      var el = list.querySelector('[data-id="' + c.id + '"]');
      el.querySelector('[data-wallet]').innerHTML = window.CupdQR.svg(S.dev.walletCode(c.id), { alt: 'Wallet pass code for ' + c.display_name });
    });
    // the universal code: one static code, stamps only; joining and treats are asked on the phone below
    customers.reduce(function (p, c) {
      return p.then(function () { return S.dev.universalCode(c.id); }).then(function (code) {
        var el = list.querySelector('[data-id="' + c.id + '"]'), v = code.replace(/^CUPD:U1:/, '');
        el.querySelector('[data-uni]').innerHTML = window.CupdQR.svg(code, { alt: 'Universal Cupd. code for ' + c.display_name });
        el.querySelector('[data-uni-text]').textContent = v.match(/.{5}/g).join('-') + ' · static · stamps only';
      });
    }, Promise.resolve());
    var issued = 0, busy = false;
    function refresh() {
      var t = Date.now();
      if (t - issued > 45000 && !busy) {
        busy = true;
        // one token per customer, like loyalty_issue_customer_token(); shared via the dev server
        customers.reduce(function (p, c) {
          return p.then(function () { return S.dev.issueToken(c.id); }).then(function (tok) {
            var el = list.querySelector('[data-id="' + c.id + '"]');
            el.querySelector('[data-app]').innerHTML = window.CupdQR.svg(tok.code, { alt: 'App code for ' + c.display_name });
            el.querySelector('[data-manual]').textContent = tok.manual_code;
          });
        }, window.CupdBizFixtures.pull()).then(function () { issued = Date.now(); busy = false; });
      }
      customers.forEach(function (c) {
        var el = list.querySelector('[data-id="' + c.id + '"]');
        el.querySelector('[data-left]').textContent = issued ? 'new code in ' + Math.max(0, Math.ceil((45000 - (t - issued)) / 1000)) + 's · single use · 60s' : '';
      });
    }
    function balances() {
      return window.CupdBizFixtures.pull().then(function () {
        var b = S.dev.balances(customers[0].id);
        var ul = list.querySelector('[data-bal]');
        ul.innerHTML = b.map(function (x) { return '<li><span>' + esc(x.business) + '</span><strong>' + x.balance + ' / ' + x.stamps_required + '</strong></li>'; }).join('');
      });
    }
    /* The customer's phone: stands in for the approval push in the Cupd. app. */
    var phone = document.createElement('section');
    phone.className = 'dc-phone'; phone.setAttribute('aria-live', 'polite');
    list.insertBefore(phone, list.firstChild);
    var shown = '';
    function approvals() {
      return window.CupdBizFixtures.pull().then(function () {
        var reqs = S.dev.pendingApprovals().concat(S.dev.pendingPrompts ? S.dev.pendingPrompts() : []);
        var sig = reqs.map(function (x) { return x.id; }).join();
        if (sig !== shown) {
          shown = sig;
          phone.innerHTML = '<h2>customer’s phone</h2>' + (reqs.length ? reqs.map(function (x) {
            return '<div class="dc-req" data-req="' + esc(x.id) + '"><p><strong>' + esc(x.business) + '</strong> · ' + esc(x.location) + '</p>' +
              '<p class="dc-req-q">' + (x.kind === 'join' ? esc(x.customer) + ': join ' + esc(x.business) + '’s card?' : x.kind === 'redeem' ? esc(x.customer) + ': use ' + esc(x.reward_name) + ' now?' : 'Redeem ' + esc(x.reward_name) + ' from ' + esc(x.customer) + '’s Treats Card?') + '</p>' +
              '<p class="muted" data-req-left></p>' +
              '<div class="dc-req-btns"><button type="button" data-yes>' + (x.kind === 'join' ? 'join' : x.kind ? 'yes' : 'approve') + '</button><button type="button" data-no>' + (x.kind ? 'not now' : 'decline') + '</button></div></div>';
          }).join('') : '<p class="muted">No requests. Questions for the customer appear here: joining a new café, using a treat with the universal code, or a Treats Card redemption at a café that opted in.</p>');
          reqs.forEach(function (x) {
            var el = phone.querySelector('[data-req="' + x.id + '"]');
            function answer(yes) { el.querySelectorAll('button').forEach(function (b) { b.disabled = true; }); (x.kind ? S.dev.respondPrompt(x.id, yes) : S.dev.respondApproval(x.id, yes)).then(function () { shown = ''; approvals(); }); }
            el.querySelector('[data-yes]').addEventListener('click', function () { answer(true); });
            el.querySelector('[data-no]').addEventListener('click', function () { answer(false); });
          });
        }
        reqs.forEach(function (x) {
          var el = phone.querySelector('[data-req="' + x.id + '"] [data-req-left]');
          if (el) el.textContent = 'expires in ' + Math.max(0, Math.ceil((x.expires_at - Date.now()) / 1000)) + ' s';
        });
      });
    }
    approvals(); setInterval(approvals, 1000);
    refresh(); balances();
    setInterval(refresh, 1000);
    setInterval(balances, 4000);
    var again = document.createElement('p');
    again.className = 'dc-lead';
    again.innerHTML = 'Jamie’s balances above are the same customer at three different cafés: one membership, independent cards. Scanning at one café never shows the others.';
    list.appendChild(again);
  });
})();
