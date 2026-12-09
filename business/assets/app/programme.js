/* Programme: the card, its rewards and rules, and how it looks in the
   Cupd. app. Owners edit; managers see it read-only. One programme covers
   every participating location of the business. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U;
  var DEFAULTS = { name: 'Coffee card', stamps_required: 8, max_stamps_per_visit: 1, cooldown_minutes: 10, daily_cap: 3, status: 'active', eligible_purchases: '', terms: '' };
  var BRAND_DEFAULT = { display_name: '', logo: null, bg: '#111111', fg: '#F5F1E8', label: '#A88A63' };

  App.page({
    id: 'programme', title: 'Treats rewards', perm: 'programme', treats: true, locationPicker: false,
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      return S.programme(b.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var p = Object.assign({}, DEFAULTS, r.programme || {});
        var rewards = (r.rewards.length ? r.rewards : [{ id: null, name: 'Any drink', stamps_cost: p.stamps_required }]).map(function (x) { return { id: x.id, name: x.name, stamps_cost: x.stamps_cost }; });
        var brand = Object.assign({}, BRAND_DEFAULT, { display_name: b.name }, r.brand || {});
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
            sec('rewards', 'What a customer can redeem, and how many stamps each costs. Removing a reward never changes anyone’s stamps.',
              '<div id="pg-rewards" class="form"></div>' + (edit ? '<div><button type="button" class="btn btn-ghost btn-small" id="pg-add">add a reward</button></div>' : '')) +
            sec('rules', 'Limits that stop mistakes and misuse at the counter. The backend enforces them on every scan.',
              '<div class="fld-row">' +
                '<div class="fld"><span class="lbl" id="pg-pv-l">most stamps per visit</span>' + stepper('pg-pv', p.max_stamps_per_visit, 1, 10, 'pg-pv-l') + '</div>' +
                '<div class="fld"><span class="lbl" id="pg-cd-l">minutes between visits</span>' + stepper('pg-cd', p.cooldown_minutes, 0, 240, 'pg-cd-l', 5) + '</div>' +
                '<div class="fld"><span class="lbl" id="pg-dc-l">most stamps per day</span>' + stepper('pg-dc', p.daily_cap, 1, 50, 'pg-dc-l') + '</div>' +
              '</div>') +
            sec('redeeming from the Treats Card', 'A Treats Card in Wallet can always collect stamps. Rewards need proof that the customer is really there.',
              (typeof p.wallet_approval === 'boolean'
                ? '<div class="fld"><label class="check"><input type="checkbox" id="pg-wa"' + (p.wallet_approval ? ' checked' : '') + '> <span>let customers redeem from their Treats Card by approving on their phone</span></label>' +
                  '<span class="hint">When it’s off, customers redeem by showing their code in Cupd. Saved straight away. In development: not advertised to customers yet.</span><span class="hint" id="pg-wa-msg" role="status"></span></div>'
                : '<p class="muted">Customers redeem by showing their code in Cupd. Phone approval isn’t available for this account yet.</p>')) +
            sec('what counts', 'Plain words your team and customers can follow.',
              fld('pg-elig', 'eligible purchases', '<textarea id="pg-elig" maxlength="300">' + U.esc(p.eligible_purchases) + '</textarea>', 'For example: any hot or iced drink.') +
              fld('pg-terms', 'terms', '<textarea id="pg-terms" maxlength="2000">' + U.esc(p.terms) + '</textarea>', 'Shown under the card in the Cupd. app.')) +
            sec('look', 'How your card appears in the Cupd. app. The Cupd. Treats Card in Apple Wallet stays one universal Cupd. design.',
              fld('pg-dn', 'name on the card', '<input type="text" id="pg-dn" maxlength="40" value="' + U.esc(brand.display_name) + '">') +
              '<div class="fld"><span class="lbl">logo</span><div class="logo-up"><div class="logo-box" id="pg-logo-box">' + (brand.logo ? '<img alt="" src="' + U.esc(brand.logo) + '">' : 'none') + '</div>' +
                (edit ? '<label class="btn btn-ghost btn-small" for="pg-logo">upload</label><input type="file" id="pg-logo" class="sr" accept="image/png,image/jpeg,image/webp"><button type="button" class="link-btn" id="pg-logo-x"' + (brand.logo ? '' : ' hidden') + '>remove</button>' : '') +
                '</div><span class="hint">Square PNG, JPEG or WebP, under 200 KB.</span><span class="err" id="pg-logo-err" role="alert"></span></div>' +
              '<div class="colours">' + colour('pg-bg', 'card', brand.bg) + colour('pg-fg', 'text', brand.fg) + colour('pg-lb', 'accent', brand.label) + '</div>' +
              '<p class="contrast" id="pg-contrast" aria-live="polite"></p>') +
            sec('locations', 'The programme runs at every participating location. Per-location programmes may come later.',
              '<dl class="facts">' + r.locations.map(function (l) { return '<dt>' + U.esc(l.name) + '</dt><dd>' + (l.entitled ? '<span class="status">loyalty active</span>' : '<span class="status status-off">not covered by a plan</span>') + '</dd>'; }).join('') + '</dl>') +
            (edit ? '<div class="savebar" id="pg-save" hidden><span id="pg-save-msg">Unsaved changes</span><span class="toolbar"><button type="button" class="btn btn-small btn-ghost" id="pg-undo">discard</button><button type="submit" class="btn btn-small" id="pg-submit">save programme</button></span></div>' : '') +
          '</form>' +
          '<aside class="preview" aria-label="preview in the Cupd. app"><div class="pv-phone"><div class="pv-screen" id="pv"></div></div><p class="pv-cap">Preview of your card in the Cupd. app. Illustration only; the app is updated separately.</p></aside>' +
          '</div>';

        var form = U.$('#pg-form');
        drawRewards();
        wireSteppers(form);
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
          U.$('#pg-logo').addEventListener('change', readLogo);
          U.$('#pg-logo-x').addEventListener('click', function () { brand.logo = null; drawLogo(); changed(); });
          U.$('#pg-undo').addEventListener('click', function () { ctx.render(); });
          form.addEventListener('submit', function (e) { e.preventDefault(); save(); });
          U.$$('.colour-in', form).forEach(function (w) {
            var c = U.$('input[type="color"]', w), t = U.$('input[type="text"]', w);
            c.addEventListener('input', function () { t.value = c.value.toUpperCase(); });
            t.addEventListener('input', function () { if (/^#[0-9A-Fa-f]{6}$/.test(t.value)) c.value = t.value; });
          });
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
        function readLogo() {
          var f = this.files[0], err = U.$('#pg-logo-err');
          err.textContent = '';
          if (!f) return;
          if (['image/png', 'image/jpeg', 'image/webp'].indexOf(f.type) === -1) { err.textContent = 'Use a PNG, JPEG or WebP image.'; return; }
          if (f.size > 200 * 1024) { err.textContent = 'That image is over 200 KB. Try a smaller one.'; return; }
          var fr = new FileReader();
          fr.onload = function () { brand.logo = fr.result; drawLogo(); changed(); };
          fr.readAsDataURL(f);
        }
        function drawLogo() {
          var box = U.$('#pg-logo-box');
          box.innerHTML = brand.logo ? '<img alt="">' : 'none';
          if (brand.logo) U.$('img', box).src = brand.logo;
          var x = U.$('#pg-logo-x'); if (x) x.hidden = !brand.logo;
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
          };
        }
        function currentBrand() {
          return { display_name: val('pg-dn').trim(), logo: brand.logo, bg: val('pg-bg-t').toUpperCase(), fg: val('pg-fg-t').toUpperCase(), label: val('pg-lb-t').toUpperCase() };
        }

        function preview() {
          var c = current(), br = currentBrand();
          var hex = /^#[0-9A-F]{6}$/;
          var bg = hex.test(br.bg) ? br.bg : '#111111', fg = hex.test(br.fg) ? br.fg : '#F5F1E8', lb = hex.test(br.label) ? br.label : fg;
          var name = br.display_name || b.name;
          var req = Math.max(2, Math.min(50, c.stamps_required || 2));
          var have = Math.min(req - 1, Math.round(req * 0.6));
          var dots = ''; for (var i = 0; i < Math.min(req, 20); i++) dots += '<i' + (i < have ? ' class="on"' : '') + '></i>';
          var pv = U.$('#pv');
          pv.innerHTML = '<div class="pv-bar"><span>9:41</span><span>●●●</span></div><div class="pv-h">your cards.</div>' +
            (c.status === 'paused' ? '<span class="pv-paused">paused by the café</span>' : '') +
            '<div class="pv-card" id="pv-card"><div class="pv-card-top"><span class="pv-logo" id="pv-logo"></span><div><div class="pv-name"></div><div class="pv-prog"></div></div></div>' +
            '<div class="pv-dots">' + dots + '</div><div class="pv-foot"><span>' + have + ' of ' + req + '</span><span>' + (req - have) + ' to go</span></div></div>' +
            '<ul class="pv-list">' + c.rewards.filter(function (x) { return x.name; }).map(function (x) { return '<li><span></span><span>' + U.esc(x.stamps_cost || '?') + ' stamps</span></li>'; }).join('') + '</ul>' +
            '<div class="pv-terms"></div>';
          // text goes in through textContent; colours through the CSSOM
          U.$('.pv-name', pv).textContent = name;
          U.$('.pv-prog', pv).textContent = c.name || 'Loyalty card';
          U.$$('.pv-list li span:first-child', pv).forEach(function (s, i) { s.textContent = c.rewards.filter(function (x) { return x.name; })[i].name; });
          U.$('.pv-terms', pv).textContent = [c.eligible_purchases, c.terms].filter(Boolean).join(' ');
          var card = U.$('#pv-card'); card.style.background = bg; card.style.color = fg;
          U.$('.pv-prog', pv).style.color = lb;
          var logo = U.$('#pv-logo');
          if (br.logo) { var im = document.createElement('img'); im.alt = ''; im.src = br.logo; logo.appendChild(im); }
          else { logo.textContent = name.charAt(0).toUpperCase(); logo.style.background = fg; logo.style.color = bg; }
          var r1 = ratio(bg, fg), r2 = ratio(bg, lb);
          var cn = U.$('#pg-contrast');
          var okText = r1 >= 4.5, okLabel = r2 >= 3;
          cn.className = 'contrast' + (okText && okLabel ? '' : ' bad');
          cn.textContent = 'Contrast: text ' + r1.toFixed(1) + ':1 ' + (okText ? '✓' : '(needs 4.5:1)') + ' · accent ' + r2.toFixed(1) + ':1 ' + (okLabel ? '✓' : '(needs 3:1)');
        }

        function save() {
          var c = current(), br = currentBrand();
          U.$$('.fld.has-err', form).forEach(function (f) { f.classList.remove('has-err'); });
          var problem = check(c, br);
          if (problem) { U.toast(problem.msg); var f = U.$('#' + problem.id); if (f) { var w = f.closest('.fld, .colour'); if (w) w.classList.add('has-err'); f.focus(); } return; }
          var btn = U.$('#pg-submit'); U.busy(btn, true);
          U.$('#pg-save-msg').textContent = 'Saving…';
          S.saveProgramme(b.id, c).then(function (res) {
            if (!res.ok) return res;
            return S.saveBrand(b.id, br);
          }).then(function (res) {
            U.busy(btn, false);
            if (!res.ok) { U.$('#pg-save-msg').textContent = 'Not saved'; U.toast(saveMessage(res)); return; }
            dirty = false; U.toast('Programme saved.'); ctx.render();
          });
        }
        window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
      });
    },
  });

  function check(c, br) {
    if (!c.name) return { id: 'pg-name', msg: 'Give the programme a name.' };
    if (!(c.stamps_required >= 2 && c.stamps_required <= 50)) return { id: 'pg-req', msg: 'A full card needs between 2 and 50 stamps.' };
    for (var i = 0; i < c.rewards.length; i++) {
      if (!c.rewards[i].name) return { id: 'rw-n-' + i, msg: 'Name reward ' + (i + 1) + '.' };
      if (!(c.rewards[i].stamps_cost >= 1 && c.rewards[i].stamps_cost <= 50)) return { id: 'rw-c-' + i, msg: 'Reward ' + (i + 1) + ' needs between 1 and 50 stamps.' };
    }
    if (c.max_stamps_per_visit > c.daily_cap) return { id: 'pg-pv', msg: 'Stamps per visit can’t be more than the daily limit.' };
    var hex = /^#[0-9A-F]{6}$/;
    if (!hex.test(br.bg)) return { id: 'pg-bg-t', msg: 'Use #RRGGBB for the card colour.' };
    if (!hex.test(br.fg)) return { id: 'pg-fg-t', msg: 'Use #RRGGBB for the text colour.' };
    if (!hex.test(br.label)) return { id: 'pg-lb-t', msg: 'Use #RRGGBB for the accent colour.' };
    if (ratio(br.bg, br.fg) < 4.5) return { id: 'pg-fg-t', msg: 'The text colour is hard to read on the card colour. Choose more contrast.' };
    return null;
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
  function colour(id, label, v) {
    return '<div class="colour"><span id="' + id + '-l">' + label + '</span><span class="colour-in"><input type="color" id="' + id + '" value="' + U.esc(v) + '" aria-labelledby="' + id + '-l"><input type="text" id="' + id + '-t" value="' + U.esc(v.toUpperCase()) + '" maxlength="7" aria-labelledby="' + id + '-l" spellcheck="false"></span></div>';
  }
  function lum(hex) {
    var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function ratio(a, b) {
    if (!/^#[0-9A-Fa-f]{6}$/.test(a) || !/^#[0-9A-Fa-f]{6}$/.test(b)) return 1;
    var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
})();
