/* ==========================================================================
   Cupd. for cafés: the claim journey (/cafes/claim/), contract §6.
   Sign in → find the café → your details → sent. Searching needs a
   signed-in Cupd. account, so signing in comes first. Uses the same
   service layer as the dashboard, so it runs on the fictional fixtures
   in the private preview and the demo. On the live site, until the
   backend is connected, it explains how to claim in the app instead.

   Links from outreach emails can open a café directly:
     /cafes/claim/?cafe=<café id>
   Approval is done by a person at Cupd., on the server.
   ========================================================================== */
(function () {
  'use strict';
  var S = window.CupdBizService, P = window.CupdPreview, N = window.CupdNext;
  var esc = P.esc;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  var state = { cafe: null, user: null, claims: [], step: 'account' };
  var wanted = new URLSearchParams(location.search).get('cafe');
  if (wanted && !/^[a-z0-9-]{3,64}$/i.test(wanted)) wanted = null;
  var note = $('[data-mode-note]');

  function busy(btn, on) { if (!btn) return; btn.disabled = on; if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy'); }
  function errBox(form, code, extra) {
    var el = $('[data-err]', form);
    el.innerHTML = code ? '<div class="cf-alert is-error" role="alert"><p>' + esc(S.message(code)) + '</p>' + (extra || '') + '</div>' : '';
  }
  function mailLink(t) { return esc(t).replace('support@cupd.co.uk', '<a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>'); }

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
  var ORDER = ['account', 'find', 'details', 'done'];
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
    return '<div class="cl-chosen"><span class="cl-chosen-k">Claiming</span><b>' + esc(c.name) + '</b><span>' + esc(c.address) + '</span>' +
      (state.user ? '<button type="button" class="dc-link" data-change>change</button>' : '') + '</div>';
  }
  function mine(cafeId) { return state.claims.filter(function (c) { return c.cafe_id === cafeId; })[0] || null; }
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-change]') || e.target.closest('[data-back]')) { state.cafe = null; go('find'); $('#cl-q').focus(); }
  });

  /* -------------------------------------------------------------- account */
  var accTabs = $$('[data-acc]');
  accTabs.forEach(function (b) {
    b.addEventListener('click', function () {
      accTabs.forEach(function (x) { x.setAttribute('aria-selected', String(x === b)); });
      $('[data-signin]').hidden = b.getAttribute('data-acc') !== 'signin';
      $('[data-signup]').hidden = b.getAttribute('data-acc') !== 'signup';
    });
  });
  function invalid(input, bad) { input.setAttribute('aria-invalid', String(!!bad)); return !!bad; }
  /* Where to come back to after confirming an email (contract §15). */
  function rememberReturn() { N.remember('/cafes/claim/' + (state.cafe || wanted ? '?cafe=' + (state.cafe ? state.cafe.id : wanted) : '')); }
  if (window.CupdOAuth) window.CupdOAuth.render($('[data-oauth]'), '/cafes/claim/' + (wanted ? '?cafe=' + wanted : ''));
  $('[data-signin]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget, em = $('#si-email'), pw = $('#si-pw'), btn = $('button[type="submit"]', f);
    var bad = invalid(em, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim())) | invalid(pw, !pw.value);
    if (bad) return errBox(f, 'invalid_credentials');
    busy(btn, true); errBox(f, null);
    S.signIn(em.value.trim(), pw.value).then(function (r) {
      busy(btn, false);
      if (!r.ok) {
        if (r.code === 'email_not_confirmed' && S.dev) { rememberReturn(); return errBox(f, r.code, '<p><a href="' + esc(S.dev.confirmLink(em.value.trim())) + '">Open the confirmation email (preview)</a></p>'); }
        return errBox(f, r.code);
      }
      state.user = r.user; afterSignIn();
    });
  });
  /* Username (contract §2): checked before sign-up, because an invalid or
     taken one would make the whole sign-up fail. */
  var USER = /^[a-z0-9._]{3,20}$/, userIn = $('#su-user'), userHint = $('[data-user-hint]'), userHintText = userHint.textContent;
  userIn.addEventListener('input', function () { var v = userIn.value.toLowerCase().replace(/[^a-z0-9._]/g, ''); if (v !== userIn.value) userIn.value = v; userHint.textContent = userHintText; userIn.removeAttribute('aria-invalid'); });
  userIn.addEventListener('blur', function () {
    var v = userIn.value.trim(); if (!v) return;
    if (!USER.test(v)) { invalid(userIn, true); userHint.textContent = S.message('invalid_username'); return; }
    S.isUsernameAvailable(v).then(function (r) { if (userIn.value.trim() !== v) return; var bad = r.ok && !r.available; invalid(userIn, bad); userHint.textContent = bad ? S.message('username_taken') : r.ok ? '@' + v + ' is available.' : userHintText; });
  });
  $('[data-signup]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget, nm = $('#su-name'), em = $('#su-email'), pw = $('#su-pw'), btn = $('button[type="submit"]', f);
    if (invalid(nm, nm.value.trim().length < 2)) return errBox(f, 'invalid_name');
    if (invalid(userIn, !USER.test(userIn.value.trim()))) return errBox(f, 'invalid_username');
    if (invalid(em, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim()))) return errBox(f, 'invalid_email');
    if (invalid(pw, pw.value.length < 8)) return errBox(f, 'weak_password');
    busy(btn, true); errBox(f, null);
    rememberReturn();
    S.signUp(nm.value.trim(), em.value.trim(), pw.value, userIn.value.trim()).then(function (r) {
      busy(btn, false);
      if (!r.ok) return errBox(f, r.code);
      // No session until the email is confirmed. The confirm page brings them back here.
      $('[data-signin]').hidden = true; f.hidden = true; $('.cl-switch').hidden = true;
      var box = $('[data-check-email]'); box.hidden = false;
      box.innerHTML = '<div class="cf-alert"><p><strong>Check your email.</strong></p><p>We’ve sent a link to <strong>' + esc(r.email) + '</strong>. Open it on this device to confirm your address, and you’ll come straight back to your claim.</p>' +
        (S.dev ? '<p><a class="btn btn-small" href="' + esc(S.dev.confirmLink(r.email)) + '">Open the confirmation email (preview)</a></p>' : '') +
        '<p class="cl-small">Nothing arrived after a few minutes? Check spam, or email <a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>.</p></div>';
      box.setAttribute('tabindex', '-1'); box.focus();
    });
  });
  function afterSignIn() {
    loadClaims().then(function () {
      if (state.cafe || wanted) return pick(state.cafe ? state.cafe.id : wanted);
      go('find');
    });
  }

  /* ----------------------------------------------------------------- find */
  var results = $('[data-results]'), q = $('#cl-q'), t = null, seq = 0;
  function renderResults(list, term) {
    if (!term || term.length < 2) { results.innerHTML = ''; return; }
    if (!list.length) {
      results.innerHTML = '<div class="cl-empty"><p><strong>No cafés match “' + esc(term) + '”.</strong></p><p>Try the street name, or fewer words. If your café isn’t on Cupd. yet, email <a href="mailto:support@cupd.co.uk?subject=Add%20my%20caf%C3%A9">support@cupd.co.uk</a> with its name and address and we’ll add it.</p></div>';
      return;
    }
    results.innerHTML = '<ul class="cl-results" aria-label="Matching cafés">' + list.map(function (c) {
      var m = mine(c.cafe_id), tag = '';
      if (m && m.status === 'approved') tag = '<span class="cf-status is-now">Yours</span>';
      else if (m && m.review_state === 'needs_info') tag = '<span class="cf-status is-soon">We need more information</span>';
      else if (m && m.status === 'pending') tag = '<span class="cf-status is-soon">Your claim is being checked</span>';
      else if (c.claimed) tag = '<span class="cf-status">Already claimed</span>';
      var can = !c.claimed && !(m && (m.status === 'approved' || (m.status === 'pending' && m.review_state !== 'needs_info')));
      return '<li><button type="button" class="cl-result" data-cafe="' + esc(c.cafe_id) + '"' + (can ? '' : ' aria-disabled="true"') + '>' +
        '<span class="cl-r-name">' + esc(c.name) + '</span><span class="cl-r-addr">' + esc(c.address) + '</span>' +
        '<span class="cl-r-meta">' + tag + '</span><span class="cl-r-go" aria-hidden="true">' + (can ? (m ? 'Update my claim →' : 'This is mine →') : '') + '</span></button></li>';
    }).join('') + '</ul>';
  }
  function search() {
    var term = q.value.trim(), my = ++seq;
    if (term.length < 2) return renderResults([], term);
    results.innerHTML = '<p class="cl-loading" role="status">Searching…</p>';
    S.cafeSearch(term).then(function (r) {
      if (my !== seq) return;
      if (!r.ok) { results.innerHTML = '<div class="cf-alert is-error" role="alert"><p>' + esc(S.message(r.code)) + '</p></div>'; return; }
      renderResults(r.cafes, term);
    });
  }
  q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(search, 250); });
  $('[data-search]').addEventListener('submit', function (e) { e.preventDefault(); search(); });
  results.addEventListener('click', function (e) {
    var b = e.target.closest('[data-cafe]'); if (!b) return;
    if (b.getAttribute('aria-disabled') === 'true') {
      var m = mine(b.getAttribute('data-cafe'));
      alertBelow(b, m ? (m.status === 'approved' ? S.message('claim_already_approved') : S.message('claim_already_pending')) : S.message('cafe_already_claimed'));
      return;
    }
    pick(b.getAttribute('data-cafe'));
  });
  function alertBelow(el, msg) {
    var old = results.querySelector('.cl-inline'); if (old) old.remove();
    var d = document.createElement('div'); d.className = 'cf-alert cl-inline'; d.setAttribute('role', 'alert');
    d.innerHTML = '<p>' + mailLink(msg) + '</p>';
    el.parentNode.appendChild(d);
  }
  /* Preselect from ?cafe= or a search result (get_cafe_public_profile). */
  function pick(id) {
    return S.cafePublicProfile(id).then(function (r) {
      wanted = null;
      if (!r.ok) { go('find'); results.innerHTML = '<div class="cf-alert is-error" role="alert"><p>We couldn’t find that café. Search for it here.</p></div>'; return; }
      var m = mine(id);
      if (r.claimed && !(m && m.status === 'approved')) { go('find'); q.value = r.cafe_name; search(); return; }
      if (m && m.status === 'approved') { go('find'); q.value = r.cafe_name; search(); return; }
      state.cafe = { id: id, name: r.cafe_name, address: r.cafe_address };
      var rev = $('[data-review]');
      rev.innerHTML = m && (m.review_state === 'needs_info' || m.status === 'rejected')
        ? '<div class="cf-alert"><p><strong>' + (m.review_state === 'needs_info' ? 'We need a little more information.' : 'We couldn’t approve your last claim.') + '</strong></p>' + (m.review_message ? '<p>' + mailLink(m.review_message) + '</p>' : '') + '<p>Update your details below and send it again.</p></div>' : '';
      prefill(m);
      go('details');
    });
  }
  function prefill(m) {
    $('#c-biz').value = m && m.business_name ? m.business_name : $('#c-biz').value || state.cafe.name;
    if (!$('#c-email').value && state.user) $('#c-email').value = state.user.email;
  }

  /* -------------------------------------------------------------- details */
  $('[data-claim]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.currentTarget, btn = $('button[type="submit"]', f);
    var biz = $('#c-biz'), em = $('#c-email'), nt = $('#c-note'), ok = $('#c-confirm');
    if (invalid(biz, biz.value.trim().length < 2)) { biz.focus(); return errBox(f, 'invalid_business_name'); }
    if (invalid(em, !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim()))) { em.focus(); return errBox(f, 'invalid_business_email'); }
    if (invalid(nt, nt.value.length > 1000)) { nt.focus(); return errBox(f, 'note_too_long'); }
    if (!ok.checked) { ok.focus(); f.querySelector('[data-err]').innerHTML = '<div class="cf-alert is-error" role="alert"><p>Please confirm that you own or manage this café.</p></div>'; return; }
    busy(btn, true); errBox(f, null);
    S.submitClaim(state.cafe.id, biz.value.trim(), em.value.trim(), nt.value.trim()).then(function (r) {
      busy(btn, false);
      if (!r.ok) return errBox(f, r.code);
      $('[data-done-text]').innerHTML = 'Your claim for <strong>' + esc(state.cafe.name) + '</strong> is with us. We’ll email <strong>' + esc(state.user.email) + '</strong> to confirm, then again when it’s been checked or if we need anything else.';
      go('done'); loadClaims();
      if (r.claim_id) evidencePanel($('[data-evidence-done]'), r.claim_id, true);
    });
  });

  /* ------------------------------------------------------------- evidence
     Contract §6 (v2.3.0): reserve → upload to the PRIVATE claim-evidence
     bucket → finish. PDF, JPEG or PNG, up to 10 MB each, 5 per claim, while
     the claim is being checked. Only the reviewer can open the files: you
     see names and sizes, never links. Deleted 90 days after the decision. */
  var EV_MIME = ['application/pdf', 'image/jpeg', 'image/png'], EV_MAX = 10 * 1024 * 1024;
  var EV_CODE = { invalid_mime: 'evidence_invalid_mime', too_large: 'evidence_too_large' };
  function size(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function evidencePanel(slot, claimId, intro) {
    slot.innerHTML = '<div class="cl-ev">' +
      (intro ? '<h3 class="cl-ev-h">Speed things up: add evidence</h3>' : '<h3 class="cl-ev-h">Evidence for this claim</h3>') +
      '<p class="cl-p">Optional, but it helps us approve your claim sooner. Any of these works:</p>' +
      '<ul class="cl-ev-list"><li>A business document in the café’s name: a business rates or utility bill, a lease, a supplier invoice, a food hygiene registration or a Companies House listing</li>' +
      '<li>An email from the café’s own domain (forward it to <a href="mailto:support@cupd.co.uk">support@cupd.co.uk</a>, or add a screenshot)</li>' +
      '<li>A link to the café’s official social account (add it to the note on your claim)</li></ul>' +
      '<p class="cl-small"><strong>Please don’t send personal ID</strong>, like a passport or driving licence. Files are private: only the Cupd. team checking your claim can open them, and we delete them 90 days after our decision.</p>' +
      '<div class="field"><label for="ev-' + esc(claimId) + '">Add files</label><input type="file" id="ev-' + esc(claimId) + '" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple data-ev-input>' +
      '<span class="hint">PDF, JPEG or PNG, up to 10 MB each, 5 files at most.</span></div>' +
      '<div data-ev-err aria-live="polite"></div><ul class="cl-ev-files" data-ev-files aria-label="Files added"></ul></div>';
    var input = $('[data-ev-input]', slot), list = $('[data-ev-files]', slot), err = $('[data-ev-err]', slot);
    function show(code, name) { err.innerHTML = '<div class="cf-alert is-error" role="alert"><p>' + (name ? '<strong>' + esc(name) + '</strong>: ' : '') + esc(S.message(EV_CODE[code] || code)) + '</p></div>'; }
    function refresh() {
      return S.claimEvidenceList(claimId).then(function (r) {
        if (!r.ok) return show(r.code);
        list.innerHTML = r.files.map(function (f) { return '<li><span>' + esc(f.file_name) + '</span><span class="cl-when">' + esc(size(f.bytes)) + ' · added</span></li>'; }).join('');
        input.disabled = r.files.length >= 5;
      });
    }
    function one(file) {
      if (EV_MIME.indexOf(file.type) === -1) return Promise.resolve(show('invalid_mime', file.name));
      if (file.size > EV_MAX) return Promise.resolve(show('too_large', file.name));
      return S.claimEvidenceBegin(claimId, file.type, file.size, file.name).then(function (b) {
        if (!b.ok) return show(b.code, file.name);
        return S.claimEvidenceUpload(b.path, file).then(function (u) {
          if (!u.ok) return show(u.code, file.name);
          return S.claimEvidenceFinish(b.evidence_id).then(function (f) { if (!f.ok) show(f.code, file.name); });
        });
      });
    }
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []); err.innerHTML = '';
      if (!files.length) return;
      input.disabled = true; list.insertAdjacentHTML('beforeend', '<li class="cl-loading" role="status" data-ev-busy>Uploading…</li>');
      files.reduce(function (p, f) { return p.then(function () { return one(f); }); }, Promise.resolve()).then(function () {
        input.value = ''; input.disabled = false; return refresh();
      });
    });
    refresh();
  }

  /* --------------------------------------------------------------- status */
  var statusEl = $('[data-status]');
  function label(c) {
    if (c.status === 'approved') return ['Approved', 'is-now', 'You can manage this café now.'];
    if (c.status === 'rejected') return ['Not approved', '', c.review_message || 'We couldn’t confirm this claim. Email support@cupd.co.uk and we’ll tell you what would help.'];
    if (c.review_state === 'needs_info') return ['We need more information', 'is-soon', c.review_message || 'Please add a little more detail so we can check your claim.'];
    return ['We’re checking', 'is-soon', 'A person at Cupd. is checking your details. We’ll email you.'];
  }
  function loadClaims() {
    if (!state.user) {
      statusEl.innerHTML = '<p class="cl-p">Sign in above to see the claims you’ve sent.</p>';
      return Promise.resolve();
    }
    statusEl.innerHTML = '<p class="cl-loading" role="status">Loading your claims…</p>';
    return S.myClaims().then(function (r) {
      if (!r.ok) { statusEl.innerHTML = '<div class="cf-alert is-error" role="alert"><p>' + esc(S.message(r.code)) + '</p></div>'; return; }
      state.claims = r.claims;
      var head = '<p class="cl-p">Signed in as ' + esc(state.user.email) + '. <button type="button" class="dc-link" data-signout>Sign out</button></p>';
      if (!r.claims.length) { statusEl.innerHTML = head + '<p class="cl-p">You haven’t claimed a café yet.</p>'; return; }
      statusEl.innerHTML = head + '<ul class="cl-claims">' + r.claims.map(function (c) {
        var L = label(c), again = c.status === 'rejected' || c.review_state === 'needs_info';
        var action = c.status === 'approved' ? '<a class="btn btn-small" href="/business/app/onboarding/">Set up your café <span class="arrow" aria-hidden="true">→</span></a>'
          : again ? '<button type="button" class="btn btn-small" data-again="' + esc(c.cafe_id) + '">' + (c.review_state === 'needs_info' ? 'Add information' : 'Send again') + '</button>'
          : S.dev ? '<button type="button" class="btn btn-small btn-ghost" data-approve="' + esc(c.claim_id) + '" title="Preview only: stands in for Cupd. approving the claim">Preview: approve</button>' : '';
        return '<li><div><b>' + esc(c.cafe_name) + '</b><span>' + esc(c.cafe_address || '') + '</span><span class="cl-when">Sent ' + new Date(c.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '</span></div>' +
          '<div><span class="cf-status ' + L[1] + '">' + esc(L[0]) + '</span><p>' + mailLink(L[2]) + '</p>' + action +
          (c.status === 'pending' ? ' <button type="button" class="btn btn-small btn-ghost" data-evidence="' + esc(c.claim_id) + '" aria-expanded="false">Evidence</button><div class="cl-ev-slot" data-ev-slot="' + esc(c.claim_id) + '"></div>' : '') + '</div></li>';
      }).join('') + '</ul>';
    });
  }
  statusEl.addEventListener('click', function (e) {
    var a = e.target.closest('[data-approve]');
    if (a) { busy(a, true); S.dev.approveClaim(a.getAttribute('data-approve')).then(loadClaims); }
    var ev = e.target.closest('[data-evidence]');
    if (ev) {
      var slot = statusEl.querySelector('[data-ev-slot="' + ev.getAttribute('data-evidence') + '"]'), open = ev.getAttribute('aria-expanded') === 'true';
      ev.setAttribute('aria-expanded', String(!open));
      if (open) slot.innerHTML = ''; else evidencePanel(slot, ev.getAttribute('data-evidence'), false);
    }
    var g = e.target.closest('[data-again]');
    if (g) { pick(g.getAttribute('data-again')); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    if (e.target.closest('[data-signout]')) S.signOut().then(function () { state.user = null; state.claims = []; state.cafe = null; loadClaims(); go('account', false); });
  });

  /* --------------------------------------------------------------- start */
  S.ready().then(function () { return S.session(); }).then(function (s) {
    state.user = s.ok && s.user ? s.user : null;
    if (state.user) afterSignIn();
    else {
      go('account', false);
      loadClaims();
      if (wanted) $('[data-chosen]').innerHTML = '<div class="cl-chosen"><span class="cl-chosen-k">Claiming</span><b>Sign in to continue with your café</b></div>';
    }
  });
})();
