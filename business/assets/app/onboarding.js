/* Set-up checklist: from a claimed café to the first real stamp. Steps
   tick themselves off from real state where possible (business exists,
   plan, programme, first transaction); the rest are marked by hand. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;

  App.page({
    id: 'onboarding', title: 'set-up checklist', perm: 'subscription', locationPicker: false,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return Promise.all([
        S.myClaims(), S.onboarding(),
        b ? S.staff(b.id) : Promise.resolve(null),
        b ? S.ledger(b.id, { limit: 1, include_practice: true }) : Promise.resolve(null),
      ]).then(function (r) {
        var claims = r[0].ok ? r[0].claims : [], state = r[1].ok ? r[1].state : { done: {} };
        state.done = state.done || {};
        var staff = r[2] && r[2].ok ? r[2].members : [], anyEntry = r[3] && r[3].ok && r[3].total > 0;
        var approved = claims.filter(function (c) { return c.status === 'approved'; })[0];
        var live = b && (b.subscription_status === 'trialing' || b.subscription_status === 'active' || b.subscription_status === 'past_due');
        var steps = [
          { id: 'account', t: 'your Cupd. account', done: true, body: '<p>You’re signed in as ' + U.esc(ctx.me.user.email) + '. Your team will use their own Cupd. accounts too.</p>' },
          { id: 'claim', t: 'claim your café', done: !!b || claims.length > 0, body: claimBody() },
          { id: 'approve', t: 'Cupd. checks your claim', done: !!b, body: approveBody() },
          { id: 'plan', t: 'choose a plan', done: !!live, lock: !b, body: '<p>Claiming a café gives you a free profile. Loyalty needs a plan for each location. Founding Partners get a 30-day free trial.</p><p><a class="btn btn-small" href="/business/app/subscription/">see plans</a></p>' },
          { id: 'programme', t: 'set up your loyalty card', done: b && b.programme_status !== 'none', lock: !b, body: '<p>How many stamps for a full card, the rewards, and the limits that stop mistakes at the counter.</p><p><a class="btn btn-small" href="/business/app/programme/">set up programme</a></p>' },
          { id: 'brand', t: 'add your logo and colours', done: !!state.done.brand, manual: true, lock: !b, body: '<p>How your card looks in the Cupd. app. The Cupd. Treats Card in Apple Wallet stays one universal design, so it works at every participating café.</p><p><a class="btn btn-small btn-ghost" href="/business/app/programme/#pg-dn">edit the look</a></p>' },
          { id: 'team', t: 'add your team', done: staff.length > 1 || !!state.done.team, manual: staff.length <= 1, lock: !b, body: '<p>Invite baristas with their email. They sign in with their own Cupd. account on the shop phone or their own. No shared logins.</p><p><a class="btn btn-small btn-ghost" href="/business/app/staff/">add staff</a></p>' },
          { id: 'scanner', t: 'put the scanner on a phone', done: !!state.done.scanner, manual: true, lock: !b, body: scannerBody() },
          { id: 'test', t: 'try a test stamp', done: anyEntry || !!state.done.test, lock: !b || !live, body: testBody() },
          { id: 'poster', t: 'put the countertop QR out', done: !!state.done.poster, manual: true, lock: !b, body: '<p>Customers scan it with their phone camera to join your card in the Cupd. app.</p><div id="ob-poster"></div>' },
        ];
        var doneCount = steps.filter(function (s) { return s.done; }).length;
        var open = steps.filter(function (s) { return !s.done && !s.lock; })[0];
        el.innerHTML =
          '<section class="blk"><div class="blk-head"><h2>' + (doneCount === steps.length ? 'all set.' : 'getting ready') + '</h2><p>' + doneCount + ' of ' + steps.length + ' done</p></div>' +
          '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + steps.length + '" aria-valuenow="' + doneCount + '" aria-label="set-up progress"><i data-w="' + Math.round(100 * doneCount / steps.length) + '"></i></div>' +
          '<ol class="steps">' + steps.map(function (s, i) {
            var expanded = open && s.id === open.id;
            return '<li class="step' + (s.done ? ' done' : '') + '" id="step-' + s.id + '"><button type="button" class="step-head" aria-expanded="' + expanded + '" aria-controls="sb-' + s.id + '">' +
              '<span class="step-n"><span>' + (i + 1) + '</span></span><span>' + U.esc(s.t) + '</span><span class="step-state">' + (s.done ? 'done' : s.lock ? 'later' : 'to do') + '</span></button>' +
              '<div class="step-body" id="sb-' + s.id + '"' + (expanded ? '' : ' hidden') + '>' + (s.lock && !s.done ? '<p class="muted">Available after the steps above.</p>' : s.body) +
              (s.manual && !s.done && !s.lock ? '<p><button type="button" class="link-btn" data-mark="' + s.id + '">mark as done</button></p>' : '') + '</div></li>';
          }).join('') + '</ol></section>';

        U.$$('.step-head', el).forEach(function (h) {
          h.addEventListener('click', function () { var body = document.getElementById(h.getAttribute('aria-controls')); body.hidden = !body.hidden; h.setAttribute('aria-expanded', String(!body.hidden)); if (!body.hidden && body.id === 'sb-poster') poster(); });
        });
        U.$$('[data-mark]', el).forEach(function (x) {
          x.addEventListener('click', function () { state.done[x.getAttribute('data-mark')] = true; S.saveOnboarding(state).then(function () { ctx.render(); }); });
        });
        var ap = U.$('#ob-approve');
        if (ap) ap.addEventListener('click', function () {
          U.busy(ap, true);
          S.simulateApproval(approved.id, approved.cafe_name).then(function (x) {
            if (!x.ok) { U.busy(ap, false); return U.toast(S.message(x.code)); }
            localStorage.setItem('cupd-biz-business', x.business_id);
            U.toast('Business created (simulated).'); setTimeout(function () { location.reload(); }, 500);
          });
        });
        if (open && open.id === 'poster') poster();
        practice();
        U.paint(el);

        function claimBody() {
          if (!claims.length) return '<p>Claim your café in the Cupd. app: open your café’s page and tap “claim this café”. Cupd. checks every claim before the café can be managed.</p>';
          return '<dl class="facts">' + claims.map(function (c) { return '<dt>' + U.esc(c.cafe_name) + '</dt><dd>' + (c.status === 'approved' ? '<span class="status">approved</span>' : '<span class="status status-warn">being checked</span>') + ' <span class="muted">' + U.esc(c.address) + '</span></dd>'; }).join('') + '</dl>';
        }
        function approveBody() {
          if (b) return '<p>' + U.esc(b.name) + ' is set up with ' + U.plural(b.locations.length, 'location') + '.</p>';
          if (!approved) return '<p>Cupd. checks that you run the café before it can be managed. We’ll let you know when it’s done.</p>';
          return '<p>Your claim for ' + U.esc(approved.cafe_name) + ' is approved. In the real product Cupd. sets up your business at this point.</p>' +
            (S.dev ? '<p><button type="button" class="btn btn-small" id="ob-approve">simulate: create my business</button></p><p class="note">Development only. Creates a fictional business from the approved claim.</p>' : '');
        }
        function scannerBody() {
          return '<p>The scanner is a web page, so any phone with a camera works. No app to install from the App Store.</p>' +
            '<ol class="plan-lines"><li>1. On the counter phone, open <strong>' + U.esc(location.host) + '/business/scan/</strong> and sign in.</li>' +
            '<li>2. iPhone: Share → Add to Home Screen. Android: menu → Install app.</li><li>3. Allow the camera when asked.</li></ol>' +
            '<p><a class="btn btn-small btn-ghost" href="/business/scan/">open scanner here</a></p>';
        }
        function testBody() {
          return '<p>Make a practice stamp before your first customer. Show the code below to the scanner on another phone (or type its 8 digits). It lands on your own practice card, which customers never see and analytics never count.</p>' +
            '<div class="practice" id="ob-practice"><button type="button" class="btn btn-small" id="ob-practice-go">show a practice code</button></div>';
        }
        function practice() {
          var box = U.$('#ob-practice'); if (!box) return;
          var go = U.$('#ob-practice-go');
          go.addEventListener('click', function () {
            U.busy(go, true);
            var locId = ctx.locationId || b.locations[0].id;
            S.issuePracticeCode(locId).then(function (r) {
              U.busy(go, false);
              if (!r.ok) return U.toast(S.message(r.code));
              box.innerHTML = '<div class="poster"><small>practice code · ' + U.esc((b.locations.filter(function (l) { return l.id === locId; })[0] || {}).name || '') + '</small>' +
                '<div class="poster-qr">' + window.CupdQR.svg(r.code, { alt: 'Practice code', margin: 2 }) + '</div>' +
                '<p>or type <strong>' + U.esc(r.manual_code) + '</strong></p><small id="ob-practice-left"></small></div>' +
                '<p class="toolbar"><button type="button" class="btn btn-ghost btn-small" id="ob-practice-again">new practice code</button> <a class="btn btn-ghost btn-small" href="/business/scan/">open the scanner here</a></p>';
              var until = new Date(r.expires_at).getTime();
              var t = setInterval(function () {
                var el = U.$('#ob-practice-left'); if (!el) return clearInterval(t);
                var sec = Math.max(0, Math.round((until - Date.now()) / 1000));
                el.textContent = sec ? 'valid for ' + sec + 's · single use' : 'expired: get a new one';
                if (!sec) clearInterval(t);
              }, 1000);
              U.$('#ob-practice-again').addEventListener('click', function () { box.innerHTML = '<button type="button" class="btn btn-small" id="ob-practice-go">show a practice code</button>'; practice(); U.$('#ob-practice-go').click(); });
            });
          });
        }
        function poster() {
          var box = U.$('#ob-poster'); if (!box || box._done) return; box._done = true;
          var locs = b.locations;
          box.innerHTML = (locs.length > 1 ? '<div class="fld"><label for="ob-loc">location</label><select id="ob-loc">' + locs.map(function (l) { return '<option value="' + U.esc(l.id) + '">' + U.esc(l.name) + '</option>'; }).join('') + '</select></div>' : '') +
            '<div id="ob-p"></div><p class="toolbar"><button type="button" class="btn btn-small" id="ob-print">print</button>' + (ctx.can('programme.edit') && !b.location_scope ? ' <button type="button" class="btn btn-ghost btn-small" id="ob-regen">new code</button>' : '') + '</p>' +
            '<p class="note">One QR per location, so new members are linked to where they joined. Joining is optional: a customer’s first scan at the counter enrols them too. The cupd.co.uk/j/… link is agreed with the app but not live yet.</p>';
          var sel = U.$('#ob-loc');
          var draw = function () {
            S.joinCode(sel ? sel.value : locs[0].id).then(function (j) {
              var p = U.$('#ob-p');
              if (!j.ok) return U.error(p, j);
              var url = S.joinUrl(j.join_code);
              p.innerHTML = '<div class="poster"><span class="poster-brand">Cupd.</span><p><strong>Collect stamps at ' + U.esc(j.cafe_name) + '.</strong></p>' +
                '<div class="poster-qr">' + window.CupdQR.svg(url, { alt: 'Join ' + j.cafe_name + ' on Cupd.', margin: 2 }) + '</div>' +
                '<p>Scan with your phone camera to join, or just show your Cupd. code at the counter.</p><p>One Cupd. Treats Card for every participating coffee shop.</p><small>' + U.esc(url.replace('https://', '')) + '</small>' +
                (S.mode === 'fixtures' ? '<small>development preview · link not live</small>' : '') + '</div>';
            });
          };
          if (sel) sel.addEventListener('change', draw);
          draw();
          U.$('#ob-print').addEventListener('click', function () { window.print(); });
          var rg = U.$('#ob-regen');
          if (rg) rg.addEventListener('click', function () {
            U.dialog({ title: 'make a new code?', html: '<p>Use this if a poster has been copied somewhere it shouldn’t be. <strong>Printed posters with the old code stop working.</strong></p>',
              buttons: [{ label: 'keep this code', value: '', ghost: true }, { label: 'make a new code', value: 'go', danger: true }] })
              .then(function (v) {
                if (v !== 'go') return;
                S.regenerateJoinCode(sel ? sel.value : locs[0].id).then(function (x) { if (!x.ok) return U.toast(S.message(x.code)); U.toast('New code ready. Print the new poster.'); draw(); });
              });
          });
        }
      });
    },
  });
})();
