/* ==========================================================================
   Cupd. for cafés: the claim journey (/cafes/claim/).
   Uses the same service layer as the dashboard (CupdBizService), so it runs
   on the fictional fixture backend in the private preview and the demo, and
   on the existing Cupd. account and cafe_claims flow once the shared
   integration contract is in place. Until then, on the live site, it shows
   how to claim in the app instead.

   Links from outreach emails or Instagram can open a café directly:
     /cafes/claim/?cafe=<café id>
   ========================================================================== */
(function () {
  'use strict';
  var S = window.CupdBizService, P = window.CupdPreview;
  var esc = P.esc;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var state = { cafe: null, user: null, step: 'find' };
  var note = $('[data-mode-note]');

  function busy(btn, on) { if (!btn) return; btn.disabled = on; if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy'); }
  function errBox(form, code) {
    var el = $('[data-err]', form);
    el.innerHTML = code ? '<div class="cf-alert is-error" role="alert"><p>' + esc(S.message(code)) + '</p></div>' : '';
  }

  /* Not connected on this host: explain the in-app route instead. */
  if (!S || S.mode === 'unavailable') {
    $('.cl-layout').innerHTML = '<div class="cf-alert"><p><strong>Claiming on the website opens soon.</strong></p><p>Until then, claim in the Cupd. app: open your café’s page and tap <strong>claim this café</strong>. It’s free. Need help? Email <a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>.</p></div>' +
      '<p class="cl-actions"><a class="btn" href="https://apps.apple.com/gb/app/cupd/id6807595424">Download Cupd. <span class="arrow" aria-hidden="true">↗</span></a></p>';
    $('#status').hidden = true;
    return;
  }
  if (S.demo) note.innerHTML = '<p class="cf-demo-flag">You’re in the demo · claims here are pretend · <button type="button" class="dc-link" data-exit>exit the demo</button></p>';
  else if (S.mode === 'fixtures') note.innerHTML = '<p class="cf-demo-flag">Private preview · fictional cafés and accounts · nothing is sent</p>';
  var ex = $('[data-exit]'); if (ex) ex.addEventListener('click', function () { S.exitDemo(); });

  /* ---------------------------------------------------------------- steps */
  var ORDER = ['find', 'account', 'details', 'done'];
  function go(step, focus) {
    state.step = step;
    $$('.cl-step').forEach(function (s) { s.hidden = s.getAttribute('data-step') !== step; });
    $$('[data-p]').forEach(function (li) {
      var i = ORDER.indexOf(li.getAttribute('data-p')), c = ORDER.indexOf(step);
      li.classList.toggle('is-done', i < c); li.classList.toggle('is-now', i === c);
      if (i === c) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
    $$('[data-chosen]').forEach(function (el) { el.innerHTML = state.cafe ? chosen(state.cafe) : ''; });
    if (focus !== false) { var h = $('[data-step="' + step + '"] .cl-h'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: false }); } }
  }
  function chosen(c) {
    return '<div class="cl-chosen"><span class="cl-chosen-k">Claiming</span><b>' + esc(c.name) + '</b><span>' + esc(c.address) + '</span><button type="button" class="dc-link" data-change>change</button></div>';
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-change]') || e.target.closest('[data-back]')) { state.cafe = null; go('find'); $('#cl-q').focus(); }
  });

  /* ----------------------------------------------------------------- find */
  var results = $('[data-results]'), q = $('#cl-q'), t = null, seq = 0;
  function renderResults(list, term) {
    if (!term || term.length < 2) { results.innerHTML = ''; return; }
    if (!list.length) {
      results.innerHTML = '<div class="cl-empty"><p><strong>No cafés match “' + esc(term) + '”.</strong></p><p>Try the street name, or fewer words. If your café isn’t on Cupd. yet, email <a href="mailto:support@cupd.co.uk?subject=Add%20my%20caf%C3%A9">support@cupd.co.uk</a> with its name and address and we’ll add it.</p></div>';
      return;
    }
    results.innerHTML = '<ul class="cl-results" aria-label="Matching cafés">' + list.map(function (c) {
      var tag = c.my_claim === 'pending' ? '<span class="cf-status is-soon">Your claim is pending</span>' : c.my_claim === 'approved' ? '<span class="cf-status is-now">Yours</span>' : c.claimed ? '<span class="cf-status">Already claimed</span>' : '';
      var can = !c.claimed && !c.my_claim;
      return '<li><button type="button" class="cl-result" data-cafe="' + esc(c.id) + '"' + (can ? '' : ' aria-disabled="true"') + '>' +
        '<span class="cl-r-name">' + esc(c.name) + '</span><span class="cl-r-addr">' + esc(c.address) + '</span>' +
        '<span class="cl-r-meta">' + (c.cupds ? esc(c.cupds) + ' cupds logged here' : '') + ' ' + tag + '</span>' +
        '<span class="cl-r-go" aria-hidden="true">' + (can ? 'This is mine →' : '') + '</span></button></li>';
    }).join('') + '</ul>';
  }
  function search() {
    var term = q.value.trim(), my = ++seq;
    if (term.length < 2) return renderResults([], term);
    results.innerHTML = '<p class="cl-loading" role="status">Searching…</p>';
    S.searchCafes(term).then(function (r) {
      if (my !== seq) return;
      if (!r.ok) { results.innerHTML = '<div class="cf-alert is-error" role="alert"><p>' + esc(S.message(r.code)) + '</p></div>'; return; }
      renderResults(r.results, term);
    });
  }
  q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(search, 250); });
  $('[data-search]').addEventListener('submit', function (e) { e.preventDefault(); search(); });
  results.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cafe]'); if (!b) return;
    if (b.getAttribute('aria-disabled') === 'true') {
      var txt = b.querySelector('.cf-status');
      if (txt && /Already/.test(txt.textContent)) alertBelow(b, S.message('already_claimed'));
      else location.hash = '#status';
      return;
    }
    pick(b.getAttribute('data-cafe'));
  });
  function alertBelow(el, msg) {
    var old = results.querySelector('.cl-inline'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'cf-alert cl-inline'; d.setAttribute('role', 'alert');
    d.innerHTML = '<p>' + esc(msg).replace('support@cupd.co.uk', '<a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>') + '</p>';
    el.parentNode.appendChild(d);
  }
  function pick(id) {
    S.cafe(id).then(function (r) {
      if (!r.ok) { results.innerHTML = '<div class="cf-alert is-error" role="alert"><p>We couldn’t find that café. Search for it below.</p></div>'; return; }
      if (r.cafe.claimed) { q.value = r.cafe.name; search(); return; }
      state.cafe = r.cafe;
      go(state.user ? 'details' : 'account');
      if (state.user) prefill();
    });
  }

  /* -------------------------------------------------------------- account */
  var accTabs = $$('[data-acc]');
  accTabs.forEach(function (b) {
    b.addEventListener('click', function () {
      accTabs.forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      $('[data-signin]').hidden = b.getAttribute('data-acc') !== 'signin';
      $('[data-signup]').hidden = b.getAttribute('data-acc') !== 'signup';
    });
  });
  $$('[data-social]').forEach(function (b) {
    b.addEventListener('click', function () {
      $('[data-social-note]').innerHTML = '<div class="cf-alert"><p>Sign in with ' + (b.getAttribute('data-social') === 'apple' ? 'Apple' : 'Google') + ' will work here with the same account as the app. In this preview, use email.</p></div>';
    });
  });
  function invalid(input, bad) { input.setAttribute('aria-invalid', String(!!bad)); return !!bad; }
  $('[data-signin]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget, em = $('#si-email'), pw = $('#si-pw'), btn = $('button[type="submit"]', f);
    var bad = invalid(em, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim())) | invalid(pw, !pw.value);
    if (bad) return errBox(f, 'invalid_credentials');
    busy(btn, true); errBox(f, null);
    S.signIn(em.value.trim(), pw.value).then(function (r) {
      busy(btn, false);
      if (!r.ok) return errBox(f, r.code);
      state.user = r.user; afterSignIn();
    });
  });
  $('[data-signup]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget, nm = $('#su-name'), em = $('#su-email'), pw = $('#su-pw'), btn = $('button[type="submit"]', f);
    if (invalid(nm, nm.value.trim().length < 2)) return errBox(f, 'invalid_name');
    if (invalid(em, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim()))) return errBox(f, 'invalid_email');
    if (invalid(pw, pw.value.length < 8)) return errBox(f, 'weak_password');
    busy(btn, true); errBox(f, null);
    S.signUp(nm.value.trim(), em.value.trim(), pw.value).then(function (r) {
      busy(btn, false);
      if (!r.ok) return errBox(f, r.code);
      state.user = r.user; afterSignIn();
    });
  });
  function afterSignIn() { prefill(); go(state.cafe ? 'details' : 'find'); loadStatus(); }
  function prefill() {
    if (state.cafe && !$('#c-biz').value) $('#c-biz').value = state.cafe.name;
    if (state.user && !$('#c-email').value) $('#c-email').value = state.user.email;
  }

  /* -------------------------------------------------------------- details */
  $('[data-claim]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget, btn = $('button[type="submit"]', f);
    var biz = $('#c-biz'), em = $('#c-email'), ok = $('#c-confirm');
    if (invalid(biz, biz.value.trim().length < 2)) { biz.focus(); return errBox(f, 'invalid_business_name'); }
    if (invalid(em, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim()))) { em.focus(); return errBox(f, 'invalid_email'); }
    if (!ok.checked) { ok.focus(); return errBox(f, 'confirm_required'); }
    busy(btn, true); errBox(f, null);
    S.submitClaim({ cafe_id: state.cafe.id, business_name: biz.value.trim(), business_email: em.value.trim(), role: ($('input[name="role"]:checked', f) || {}).value,
      phone: $('#c-phone').value.trim(), evidence: $('#c-ev').value.trim(), note: $('#c-note').value.trim(), confirm: true }).then(function (r) {
      busy(btn, false);
      if (!r.ok) return errBox(f, r.code);
      $('[data-done-text]').innerHTML = 'Your claim for <strong>' + esc(state.cafe.name) + '</strong> is with us. We’ll email <strong>' + esc(em.value.trim()) + '</strong> when it’s approved, or if we need anything else.';
      go('done'); loadStatus();
    });
  });

  /* --------------------------------------------------------------- status */
  var statusEl = $('[data-status]');
  var LABEL = {
    pending: ['We’re checking', 'is-soon', 'A person at Cupd. is checking your details. We’ll email you.'],
    approved: ['Approved', 'is-now', 'You can manage this café now.'],
    rejected: ['Not approved', '', 'We couldn’t verify this claim. Email support@cupd.co.uk and we’ll tell you what would help.'],
  };
  function loadStatus() {
    if (!state.user) {
      statusEl.innerHTML = '<p class="cl-p">Sign in to see the claims you’ve sent. <button type="button" class="dc-link" data-status-signin>Sign in</button></p>';
      return;
    }
    statusEl.innerHTML = '<p class="cl-loading" role="status">Loading your claims…</p>';
    S.myClaims().then(function (r) {
      if (!r.ok) { statusEl.innerHTML = '<div class="cf-alert is-error" role="alert"><p>' + esc(S.message(r.code)) + '</p></div>'; return; }
      if (!r.claims.length) { statusEl.innerHTML = '<p class="cl-p">You haven’t claimed a café yet. <a href="#main" data-start>Find yours</a>.</p>'; return; }
      statusEl.innerHTML = '<p class="cl-p">Signed in as ' + esc(state.user.email) + '. <button type="button" class="dc-link" data-signout>Sign out</button></p><ul class="cl-claims">' + r.claims.map(function (c) {
        var L = LABEL[c.status] || [c.status, '', ''];
        var action = c.status === 'approved' ? '<a class="btn btn-small" href="/business/app/onboarding/">Manage your café <span class="arrow" aria-hidden="true">→</span></a>' :
          c.status === 'pending' && S.dev && S.dev.approveClaim ? '<button type="button" class="btn btn-small btn-ghost" data-approve="' + esc(c.id) + '" title="Preview only: stands in for Cupd. approving the claim">Preview: approve this claim</button>' : '';
        return '<li><div><b>' + esc(c.cafe_name) + '</b><span>' + esc(c.address || '') + '</span><span class="cl-when">Sent ' + new Date(c.submitted_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '</span></div>' +
          '<div><span class="cf-status ' + L[1] + '">' + esc(L[0]) + '</span><p>' + esc(L[2]).replace('support@cupd.co.uk', '<a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>') + '</p>' + action + '</div></li>';
      }).join('') + '</ul>';
    });
  }
  statusEl.addEventListener('click', function (e) {
    var a = e.target.closest('[data-approve]');
    if (a) { busy(a, true); S.dev.approveClaim(a.getAttribute('data-approve')).then(loadStatus); }
    if (e.target.closest('[data-signout]')) S.signOut().then(function () { state.user = null; loadStatus(); go('find', false); });
    if (e.target.closest('[data-status-signin]')) { state.cafe = null; go('account'); }
    if (e.target.closest('[data-start]')) { e.preventDefault(); go('find'); q.focus(); }
  });

  /* --------------------------------------------------------------- start */
  S.ready().then(function () { return S.session(); }).then(function (s) {
    state.user = s.ok && s.user ? s.user : null;
    go('find', false);
    loadStatus();
    var id = new URLSearchParams(location.search).get('cafe');
    if (id && /^[a-z0-9-]{3,64}$/i.test(id)) pick(id);
  });
})();
