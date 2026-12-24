/* Programme: the card, its rewards, rules and design. The card design
   (t-11, card-design-spec v1: stamp icon, card and accent colours, reward
   wording, logo on or off) reverses D8; the logo itself still comes from the
   café profile. The preview is drawn by treats-card.js, the same spec the
   app follows. Owners edit; managers see it read-only. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var DEFAULTS = { name: 'Coffee card', stamps_required: 8, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active', eligible_purchases: '', terms: '' };
  var TC = window.CupdTreatsCard;
  var ICON_LABEL = { cup: 'cup', takeaway: 'takeaway cup', bean: 'bean', heart: 'heart', star: 'star', leaf: 'leaf', cookie: 'cookie', cupcake: 'cupcake', flower: 'flower' };
  /* Suggestions only; any colour that passes the contrast rules can be saved. */
  var PRESETS = [['#F5F1E8', 'cream'], ['#111111', 'ink'], ['#263A4C', 'navy'], ['#2F4A3A', 'forest'], ['#7A2E2E', 'oxblood'], ['#E9D8C4', 'latte'], ['#DCE5DD', 'sage'], ['#FFFFFF', 'white']];
  var ACCENTS = [['#111111', 'ink'], ['#F5F1E8', 'cream'], ['#A88A63', 'crema'], ['#263A4C', 'navy'], ['#2F4A3A', 'forest'], ['#B5532F', 'terracotta'], ['#C9A227', 'mustard']];

  App.page({
    id: 'programme', title: 'Treats card', perm: 'loyalty.configure', treats: true,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.programme(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var p = Object.assign({}, DEFAULTS, r.programme || {});
        var rewards = (r.rewards.length ? r.rewards : [{ id: null, name: 'Any drink', stamps_cost: p.stamps_required }]).map(function (x) { return { id: x.id, name: x.name, stamps_cost: x.stamps_cost }; });
        var logo = r.logo || null;
        var design0 = TC.resolve(r.programme && r.programme.design);
        /* Card design needs t-11 (loyalty_save_card_design). A backend without it
           (production on the t-10 pilot bundle) returns no design_icons: hide the
           editor and keep the standard card rather than fail on save. */
        var designOn = !!(r.design_icons && r.design_icons.length);
        var icons = (r.design_icons && r.design_icons.length ? r.design_icons : TC.ICONS).filter(function (k) { return TC.ICONS.indexOf(k) >= 0; });
        var pvState = 'progress';
        var edit = r.can_edit, isNew = !r.programme;
        var dirty = false;

        el.innerHTML =
          (isNew ? '<div class="banner"><p><strong>No programme yet.</strong> These are sensible starting values. Change anything, then save.</p></div>' : '') +
          (!edit ? '<p class="dev-note">You can see the programme. Owners and managers for the whole business can change it.</p>' : '') +
          '<div class="split">' +
          '<form class="form" id="pg-form" novalidate>' +
            sec('the card', 'One card per customer at ' + U.esc(b.name) + ', used at every location.',
              fld('pg-name', 'programme name', '<input type="text" id="pg-name" maxlength="60" value="' + U.esc(p.name) + '" autocomplete="off">', 'Shown to customers in the Cupd. app.') +
              '<div class="fld"><span class="lbl" id="pg-req-l">stamps for a full card</span>' + stepper('pg-req', p.stamps_required, 2, 50, 'pg-req-l') + '<span class="hint">Between 2 and 50.</span></div>' +
              '<div class="fld"><span class="lbl">status</span><div class="radios" role="radiogroup" aria-label="status">' +
                radio('pg-status', 'active', 'active, staff can stamp', p.status === 'active') + radio('pg-status', 'paused', 'paused, cards kept, no stamping', p.status === 'paused') + '</div></div>') +
            (designOn ? '' : '<p class="hint pg-design-soon">Card colours, stamp icons and reward wording are coming soon. For now your card uses the standard Cupd. design.</p>') +
            (designOn ? '' : '<div hidden>') + sec('card design', 'How your card looks in the Cupd. app. The preview beside this form is drawn exactly as the app draws it. Colours that would be hard to read can’t be saved.',
              '<div class="fld"><span class="lbl" id="pg-icon-l">stamp</span><div class="pg-icons" role="radiogroup" aria-labelledby="pg-icon-l">' + icons.map(function (k) {
                return '<label class="pg-icon"><input type="radio" name="pg-icon" value="' + k + '"' + (design0.stamp_icon === k ? ' checked' : '') + '>' +
                  '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="' + U.esc(window.CupdCardIcons.paths[k]) + '"></path></svg><span>' + U.esc(ICON_LABEL[k]) + '</span></label>';
              }).join('') + '</div></div>' +
              colourField('pg-cc', 'card colour', design0.card_colour, PRESETS) +
              colourField('pg-ac', 'stamp colour', design0.accent_colour, ACCENTS) +
              '<p class="hint pg-contrast" id="pg-contrast" role="status"></p>' +
              fld('pg-rt', 'reward wording (optional)', '<input type="text" id="pg-rt" maxlength="60" value="' + U.esc(design0.reward_text || '') + '" placeholder="e.g. Your 8th coffee is on us" autocomplete="off">',
                'Shown under the stamps. Leave empty to show how many stamps are left. Up to 60 characters.') +
              '<div class="fld"><label class="check"><input type="checkbox" id="pg-sl"' + (design0.show_logo ? ' checked' : '') + '> <span>show my logo on the card</span></label>' +
                '<span class="hint">' + (logo ? 'The logo from your café profile.' : 'Add a logo on your café profile to show it here.') + '</span></div>') + (designOn ? '' : '</div>') +
            sec('rewards', 'What a customer can redeem, and how many stamps each costs. Removing a reward never changes anyone’s stamps.',
              '<div id="pg-rewards" class="form"></div>' + (edit ? '<div><button type="button" class="btn btn-ghost btn-small" id="pg-add">add a reward</button></div>' : '')) +
            sec('rules', 'Limits that stop mistakes and misuse at the counter. The backend enforces them on every scan.',
              '<div class="fld-row">' +
                '<div class="fld"><span class="lbl" id="pg-pv-l">most stamps per visit</span>' + stepper('pg-pv', p.max_stamps_per_visit, 1, 10, 'pg-pv-l') + '</div>' +
                '<div class="fld"><span class="lbl" id="pg-cd-l">minutes between visits</span>' + stepper('pg-cd', p.cooldown_minutes, 0, 240, 'pg-cd-l', 5) + '</div>' +
                '<div class="fld"><span class="lbl" id="pg-dc-l">most stamps per day</span>' + stepper('pg-dc', p.daily_cap, 1, 50, 'pg-dc-l') + '</div>' +
              '</div>') +
            (S.demo ? '' : sec('redeeming from the Treats Card', 'A Treats Card in Wallet can always collect stamps. Rewards need proof that the customer is really there.',
              (typeof p.wallet_approval === 'boolean'
                ? '<div class="fld"><label class="check"><input type="checkbox" id="pg-wa"' + (p.wallet_approval ? ' checked' : '') + '> <span>let customers redeem from their Treats Card by approving on their phone</span></label>' +
                  '<span class="hint">When it’s off, customers redeem by showing their code in Cupd. Saved straight away. In development: not advertised to customers yet.</span><span class="hint" id="pg-wa-msg" role="status"></span></div>'
                : '<p class="muted">Customers redeem by showing their code in Cupd. Phone approval isn’t available for this account yet.</p>'))) +
            sec('what counts', 'Plain words your team and customers can follow.',
              fld('pg-elig', 'eligible purchases', '<textarea id="pg-elig" maxlength="300">' + U.esc(p.eligible_purchases) + '</textarea>', 'For example: any hot or iced drink.') +
              fld('pg-terms', 'terms', '<textarea id="pg-terms" maxlength="2000">' + U.esc(p.terms) + '</textarea>', 'Shown under the card in the Cupd. app.')) +
            (edit ? '<div class="savebar" id="pg-save" hidden><span id="pg-save-msg">Unsaved changes</span><span class="toolbar"><button type="button" class="btn btn-small btn-ghost" id="pg-undo">discard</button><button type="submit" class="btn btn-small" id="pg-submit">save programme</button></span></div>' : '') +
          '</form>' +
          '<aside class="preview" aria-label="preview in the Cupd. app"><div class="chips pg-pvstate" role="group" aria-label="preview">' +
            '<button type="button" class="chip" data-pvs="progress" aria-pressed="true">in progress</button><button type="button" class="chip" data-pvs="ready" aria-pressed="false">treat ready</button></div>' +
            '<div class="pv-phone"><div class="pv-screen" id="pv"></div></div><p class="pv-cap">Your card as customers see it in the Cupd. app. Changes show here as you make them; customers see them once you save.</p></aside>' +
          '</div>';

        var form = U.$('#pg-form');
        drawRewards();
        wireSteppers(form);
        wireColours();
        U.$$('[data-pvs]').forEach(function (bt) { bt.addEventListener('click', function () { pvState = bt.getAttribute('data-pvs'); U.$$('[data-pvs]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === bt)); }); preview(); }); });
        if (!edit) U.$$('input, textarea, button', form).forEach(function (x) { x.disabled = true; });
        var wa = U.$('#pg-wa');
        if (wa && edit) {
          ['input', 'change'].forEach(function (t) { wa.addEventListener(t, function (e) { e.stopPropagation(); }); });   // not part of the programme save
          wa.addEventListener('change', function () {
            var want = wa.checked, msg = U.$('#pg-wa-msg');
            wa.disabled = true; msg.textContent = 'Saving…';
            S.setWalletApproval(b.id, want).then(function (x) {
              wa.disabled = false;
              if (!x.ok) { wa.checked = !want; msg.textContent = S.message(x.code); return; }
              wa.checked = x.wallet_approval_enabled;
              msg.textContent = x.wallet_approval_enabled ? 'On. Staff can ask customers to approve on their phone.' : 'Off. Customers redeem with the code in Cupd.';
            });
          });
        }
        form.addEventListener('input', changed);
        form.addEventListener('change', changed);
        if (edit) {
          U.$('#pg-add').addEventListener('click', function () {
            if (rewards.length >= 10) return U.toast('Up to 10 rewards.');
            rewards.push({ id: null, name: '', stamps_cost: num('pg-req') }); drawRewards(); changed();
            var ins = U.$$('#pg-rewards input[type="text"]'); ins[ins.length - 1].focus();
          });
          U.$('#pg-undo').addEventListener('click', function () { ctx.render(); });
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
        }
        preview();

        function drawRewards() {
          U.$('#pg-rewards').innerHTML = rewards.map(function (x, i) {
            return '<div class="reward-row" data-i="' + i + '">' +
              '<div class="fld"><label for="rw-n-' + i + '">reward ' + (i + 1) + '</label><input type="text" id="rw-n-' + i + '" maxlength="40" value="' + U.esc(x.name) + '" placeholder="e.g. Any drink"' + (edit ? '' : ' disabled') + '></div>' +
              '<div class="fld"><label for="rw-c-' + i + '">stamps</label><input type="number" id="rw-c-' + i + '" min="1" max="50" inputmode="numeric" value="' + x.stamps_cost + '"' + (edit ? '' : ' disabled') + '></div>' +
              (edit ? '<button type="button" class="icon-btn" data-rm="' + i + '" aria-label="remove reward ' + (i + 1) + '"' + (rewards.length === 1 ? ' disabled' : '') + '>×</button>' : '<span></span>') +
              '</div>';
          }).join('');
          U.$$('[data-rm]').forEach(function (btn) {
            btn.addEventListener('click', function () { rewards.splice(+btn.getAttribute('data-rm'), 1); drawRewards(); changed(); });
          });
        }
        function readRewards() {
          U.$$('#pg-rewards .reward-row').forEach(function (row) {
            var i = +row.getAttribute('data-i');
            rewards[i].name = U.$('input[type="text"]', row).value;
            rewards[i].stamps_cost = parseInt(U.$('input[type="number"]', row).value, 10);
          });
        }
        function changed() {
          readRewards();
          preview();
          if (!edit) return;
          dirty = true;
          U.$('#pg-save').hidden = false;
        }
        function val(id) { return U.$('#' + id).value; }
        function num(id) { return parseInt(val(id), 10); }
        function current() {
          return {
            name: val('pg-name').trim(), stamps_required: num('pg-req'), max_stamps_per_visit: num('pg-pv'), cooldown_minutes: num('pg-cd'), daily_cap: num('pg-dc'),
            status: (U.$('input[name="pg-status"]:checked') || {}).value || 'active', eligible_purchases: val('pg-elig'), terms: val('pg-terms'),
            rewards: rewards.map(function (x) { return { id: x.id, name: x.name.trim(), stamps_cost: x.stamps_cost }; }),
            design: currentDesign(),
          };
        }
        function currentDesign() {
          return { stamp_icon: (U.$('input[name="pg-icon"]:checked') || {}).value || 'cup', card_colour: val('pg-cc-hex').trim().toUpperCase(), accent_colour: val('pg-ac-hex').trim().toUpperCase(),
            reward_text: val('pg-rt').trim() || null, show_logo: U.$('#pg-sl').checked };
        }
        function sameDesign(a, b2) { return ['stamp_icon', 'card_colour', 'accent_colour', 'reward_text', 'show_logo'].every(function (k) { return (a[k] || null) === (b2[k] || null); }); }
        /* colour pickers and hex boxes stay in step; the contrast line mirrors the server's rules */
        function wireColours() {
          ['pg-cc', 'pg-ac'].forEach(function (id) {
            var pick = U.$('#' + id), hex = U.$('#' + id + '-hex');
            pick.addEventListener('input', function () { hex.value = pick.value.toUpperCase(); });
            hex.addEventListener('input', function () { if (/^#[0-9A-Fa-f]{6}$/.test(hex.value.trim())) pick.value = hex.value.trim().toLowerCase(); });
            U.$$('[data-sw="' + id + '"]').forEach(function (sw) {
              sw.style.background = sw.getAttribute('data-c');
              sw.addEventListener('click', function () { hex.value = sw.getAttribute('data-c'); pick.value = hex.value.toLowerCase(); changed(); });
            });
          });
        }
        function contrastLine(d) {
          var box = U.$('#pg-contrast'); if (!box) return;
          var okHex = function (h) { return /^#[0-9A-F]{6}$/.test(h); };
          ['pg-cc', 'pg-ac'].forEach(function (id) { var w = U.$('#' + id + '-hex').closest('.fld'); w.classList.remove('has-err'); });
          if (!okHex(d.card_colour)) { U.$('#pg-cc-hex').closest('.fld').classList.add('has-err'); box.textContent = 'Card colour: enter it as #RRGGBB.'; return; }
          if (!okHex(d.accent_colour)) { U.$('#pg-ac-hex').closest('.fld').classList.add('has-err'); box.textContent = 'Stamp colour: enter it as #RRGGBB.'; return; }
          var t = Math.max(TC.contrast(d.card_colour, TC.INK), TC.contrast(d.card_colour, TC.CREAM)), a = TC.contrast(d.card_colour, d.accent_colour);
          if (t < 4.5) U.$('#pg-cc-hex').closest('.fld').classList.add('has-err');
          if (a < 3) U.$('#pg-ac-hex').closest('.fld').classList.add('has-err');
          box.textContent = 'Text ' + t.toFixed(1) + ':1 ' + (t >= 4.5 ? '✓' : '(needs 4.5:1)') + ' · stamps ' + a.toFixed(1) + ':1 ' + (a >= 3 ? '✓' : '(needs 3:1 against the card)');
        }
        function preview() {
          var c = current();
          var req = Math.max(2, Math.min(50, c.stamps_required || 2));
          var named = c.rewards.filter(function (x) { return x.name; });
          var cheapest = named.length ? Math.min.apply(null, named.map(function (x) { return x.stamps_cost || req; })) : req;
          var have = pvState === 'ready' ? Math.min(req, cheapest) : Math.max(0, Math.min(cheapest - 1, Math.round(req * 0.6)));
          contrastLine(c.design);
          var pv = U.$('#pv');
          pv.innerHTML = '<div class="pv-bar"><span>9:41</span><span>●●●</span></div><div class="pv-h">your cards.</div>' +
            (c.status === 'paused' ? '<span class="pv-paused">paused by the café</span>' : '') + '<div id="pv-card"></div>' +
            '<ul class="pv-list">' + named.map(function (x) { return '<li><span></span><span>' + U.esc(x.stamps_cost || '?') + ' stamps</span></li>'; }).join('') + '</ul>' +
            '<div class="pv-terms"></div>';
          var w = Math.max(220, Math.min(340, pv.clientWidth - 24));
          U.$('#pv-card').appendChild(TC.render({ design: TC.resolve(c.design), cafeName: b.name, programmeName: c.name || 'Loyalty card', logoUrl: logo,
            stampsRequired: req, balance: have, rewards: named, width: w }));
          U.$$('.pv-list li span:first-child', pv).forEach(function (sp, i) { sp.textContent = named[i].name; });
          U.$('.pv-terms', pv).textContent = [c.eligible_purchases, c.terms].filter(Boolean).join(' ');
        }

        function save() {
          var c = current();
          U.$$('.fld.has-err', form).forEach(function (f) { f.classList.remove('has-err'); });
          var problem = check(c);
          if (!problem) { var dc = TC.check(c.design); if (!dc.ok) problem = { id: dc.field === 'accent_colour' ? 'pg-ac-hex' : dc.field === 'reward_text' ? 'pg-rt' : 'pg-cc-hex', msg: designMessage(dc) }; }
          if (problem) { U.toast(problem.msg); var f = U.$('#' + problem.id); if (f) { var w = f.closest('.fld'); if (w) w.classList.add('has-err'); f.focus(); } return; }
          var btn = U.$('#pg-submit'); U.busy(btn, true);
          U.$('#pg-save-msg').textContent = 'Saving…';
          S.saveProgramme(b.id, c).then(function (res) {
            if (!res.ok) { U.busy(btn, false); U.$('#pg-save-msg').textContent = 'Not saved'; U.toast(saveMessage(res)); return; }
            /* then the design (loyalty_save_card_design needs an active programme) */
            if (!designOn || (sameDesign(c.design, design0) && !isNew)) return done('Programme saved.');
            if (c.status !== 'active') return done(sameDesign(c.design, design0) ? 'Programme saved.' : 'Programme saved. The card design saves once the programme is active.');
            S.saveCardDesign(b.id, c.design).then(function (dr) {
              if (dr.ok) return done('Programme and card design saved.');
              U.busy(btn, false); U.$('#pg-save-msg').textContent = 'Programme saved; card design not saved';
              U.toast(designMessage(dr));
              var f = U.$('#' + (dr.field === 'accent_colour' ? 'pg-ac-hex' : dr.field === 'reward_text' ? 'pg-rt' : 'pg-cc-hex'));
              if (f) { f.closest('.fld').classList.add('has-err'); f.focus(); }
            });
          });
          function done(msg) { U.busy(btn, false); dirty = false; U.toast(msg); ctx.render(); }
        }
        window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
      });
    },
  });

  function check(c) {
    if (!c.name) return { id: 'pg-name', msg: 'Give the programme a name.' };
    if (!(c.stamps_required >= 2 && c.stamps_required <= 50)) return { id: 'pg-req', msg: 'A full card needs between 2 and 50 stamps.' };
    for (var i = 0; i < c.rewards.length; i++) {
      if (!c.rewards[i].name) return { id: 'rw-n-' + i, msg: 'Name reward ' + (i + 1) + '.' };
      if (!(c.rewards[i].stamps_cost >= 1 && c.rewards[i].stamps_cost <= 50)) return { id: 'rw-c-' + i, msg: 'Reward ' + (i + 1) + ' needs between 1 and 50 stamps.' };
    }
    if (c.max_stamps_per_visit > c.daily_cap) return { id: 'pg-pv', msg: 'Stamps per visit can’t be more than the daily limit.' };
    return null;
  }
  function designMessage(r) {
    if (r.code === 'low_contrast' && r.field === 'accent_colour') return 'The stamp colour is too close to the card colour (' + (r.contrast || '?') + ':1, needs ' + (r.minimum || 3) + ':1).';
    if (r.code === 'low_contrast') return 'Text won’t be readable on that card colour (' + (r.contrast || '?') + ':1, needs ' + (r.minimum || 4.5) + ':1). Choose a lighter or darker colour.';
    if (r.code === 'invalid_design' && r.field === 'reward_text') return 'Keep the reward wording to 60 characters.';
    if (r.code === 'invalid_design' && /colour/.test(r.field || '')) return 'Enter colours as #RRGGBB.';
    return window.CupdBizService.message(r.code);
  }
  function colourField(id, label, value, presets) {
    var ok = presets.filter(function (x) { return id === 'pg-cc' ? Math.max(TC.contrast(x[0], TC.INK), TC.contrast(x[0], TC.CREAM)) >= 4.5 : true; });
    return '<div class="fld pg-col"><label for="' + id + '-hex">' + label + '</label><div class="pg-col-row">' +
      '<input type="color" id="' + id + '" value="' + U.esc(value.toLowerCase()) + '" aria-label="' + label + ' picker">' +
      '<input type="text" id="' + id + '-hex" value="' + U.esc(value) + '" maxlength="7" spellcheck="false" autocomplete="off" inputmode="text">' +
      '<span class="pg-sws">' + ok.map(function (x) { return '<button type="button" class="pg-sw" data-sw="' + id + '" data-c="' + x[0] + '" aria-label="' + x[1] + '" title="' + x[1] + '"></button>'; }).join('') + '</span></div></div>';
  }
  function saveMessage(r) {
    var m = { invalid_name: 'Give the programme a name.', invalid_stamps_required: 'A full card needs between 2 and 50 stamps.', reward_required: 'Add at least one reward.',
      too_many_rewards: 'Up to 10 rewards.', invalid_reward_name: 'Every reward needs a name.', invalid_stamps_cost: 'Reward costs must be between 1 and 50 stamps.',
      invalid_max_stamps_per_visit: 'Stamps per visit must be between 1 and 10.', invalid_cooldown: 'Minutes between visits must be 0 to 240.', invalid_daily_cap: 'The daily limit must be 1 to 50.' };
    return m[r.code] || window.CupdBizService.message(r.code);
  }

  function sec(title, sub, body) { return '<section class="blk"><div class="blk-head"><h2>' + title + '</h2><p>' + sub + '</p></div><div class="form">' + body + '</div></section>'; }
  function fld(id, label, input, hint) { return '<div class="fld"><label for="' + id + '">' + label + '</label>' + input + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</div>'; }
  function radio(name, v, label, on) { return '<label><input type="radio" name="' + name + '" value="' + v + '"' + (on ? ' checked' : '') + '>' + label + '</label>'; }
  function stepper(id, v, min, max, labelId, step) {
    return '<div class="stepper" data-step="' + (step || 1) + '"><button type="button" data-d="-1" aria-label="fewer">−</button>' +
      '<input type="number" id="' + id + '" value="' + v + '" min="' + min + '" max="' + max + '" inputmode="numeric" aria-labelledby="' + labelId + '">' +
      '<button type="button" data-d="1" aria-label="more">+</button></div>';
  }
  function wireSteppers(root) {
    U.$$('.stepper', root).forEach(function (s) {
      var input = U.$('input', s), step = +s.getAttribute('data-step');
      U.$$('button', s).forEach(function (btn) {
        btn.addEventListener('click', function () {
          var v = (parseInt(input.value, 10) || 0) + step * +btn.getAttribute('data-d');
          input.value = Math.max(+input.min, Math.min(+input.max, v));
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
      });
    });
  }
})();
