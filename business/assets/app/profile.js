/* Café profile: the free part of Cupd. Business.
   Edits autosave as a private draft (only the team sees it). "Publish"
   makes them public. New photos wait for a quick check before they appear.
   The phone on the right is the same renderer the public pages use, so it
   matches how the café page is designed to look in the app. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U, P = window.CupdPreview, SAMPLE = window.CupdSample;
  var DAYS = P.DAYS, NAMES = P.DAY_NAMES;
  var TABS = [['story', 'Story'], ['photos', 'Photos'], ['menu', 'Menu'], ['hours', 'Opening hours'], ['links', 'Links & details']];

  App.page({
    id: 'profile', title: 'Café profile', perm: 'profile',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business;
      var loc = ctx.locationId ? b.locations.filter(function (l) { return l.id === ctx.locationId; })[0] : b.locations[0];
      var tab = (location.hash.slice(1) || 'story');
      var wantPreview = tab === 'preview';
      if (!TABS.some(function (t) { return t[0] === tab; })) tab = 'story';

      return S.profile(loc.id).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var pub = r.published, draft = r.draft ? r.draft : JSON.parse(JSON.stringify(pub));
        var info = { saved_at: r.saved_at, published_at: r.published_at, pending: r.pending_photos.length, hasDraft: !!r.draft };
        var saveTimer = null, saving = false, dirtyLocal = false;

        el.innerHTML =
          '<div class="pf">' +
            '<div class="pf-edit">' +
              '<div class="pf-where"><span class="muted">Editing</span> <b>' + U.esc(r.business_name) + (b.locations.length > 1 ? ' · ' + U.esc(loc.name) : '') + '</b>' + (b.locations.length > 1 ? ' <span class="muted">(switch location at the top)</span>' : '') + '</div>' +
              '<div class="pf-bar" role="status" aria-live="polite"><span class="pf-state" id="pf-state"></span><span class="pf-actions">' +
                '<button type="button" class="btn btn-ghost btn-sm" id="pf-discard">Discard draft</button><button type="button" class="btn btn-sm" id="pf-publish">Publish changes</button></span></div>' +
              '<div class="pf-tabs" role="tablist" aria-label="Profile sections">' + TABS.map(function (t) {
                return '<button type="button" role="tab" id="pt-' + t[0] + '" aria-controls="pp-' + t[0] + '" aria-selected="' + (t[0] === tab) + '"' + (t[0] === tab ? '' : ' tabindex="-1"') + ' data-tab="' + t[0] + '">' + t[1] + '</button>';
              }).join('') + '</div>' +
              TABS.map(function (t) { return '<section class="pf-panel" role="tabpanel" id="pp-' + t[0] + '" aria-labelledby="pt-' + t[0] + '"' + (t[0] === tab ? '' : ' hidden') + '></section>'; }).join('') +
            '</div>' +
            '<aside class="pf-preview" aria-label="Preview">' +
              '<div id="pf-phone"></div>' +
              '<p class="pf-cap">Preview of your draft · <button type="button" class="link-btn" id="pf-full">Open full preview</button></p>' +
            '</aside>' +
          '</div>';

        /* ------------------------------------------------ state + saving */
        function state() {
          var st = U.$('#pf-state');
          var draftDiffers = JSON.stringify(draft) !== JSON.stringify(pub);
          var txt;
          if (saving || dirtyLocal) txt = 'Saving…';
          else if (draftDiffers) txt = '● Draft saved' + (info.saved_at ? ' ' + U.when(info.saved_at) : '') + ' · not published';
          else txt = '✓ Published' + (info.published_at ? ' ' + U.when(info.published_at) : '') + ' · no unpublished changes';
          if (info.pending) txt += ' · ' + info.pending + ' photo' + (info.pending === 1 ? '' : 's') + ' waiting for review';
          st.textContent = txt;
          st.className = 'pf-state' + (draftDiffers ? ' is-draft' : '');
          U.$('#pf-publish').disabled = !draftDiffers || saving || dirtyLocal;
          U.$('#pf-discard').disabled = !draftDiffers || saving;
        }
        function phone() {
          var p = JSON.parse(JSON.stringify(draft));
          p.name = r.location.name === r.business_name || b.locations.length < 2 ? r.business_name : r.business_name;
          p.address = r.location.address; p.claimed = true; p.stats = r.stats;
          U.$('#pf-phone').innerHTML = P.cafe(p, { label: 'Preview of ' + r.business_name + ' in the Cupd. app' });
          P.paint(U.$('#pf-phone'));
        }
        function changed() {
          dirtyLocal = true; phone(); state();
          clearTimeout(saveTimer);
          saveTimer = setTimeout(save, 700);
        }
        function save() {
          saving = true; state();
          return S.saveProfile(loc.id, draft).then(function (x) {
            saving = false;
            if (!x.ok) { U.toast(S.message(x.code)); U.$('#pf-state').textContent = '⚠ Not saved: ' + S.message(x.code); U.$('#pf-publish').disabled = true; return; }
            dirtyLocal = false; info.saved_at = x.saved_at; info.hasDraft = true; state();
          });
        }
        U.$('#pf-publish').addEventListener('click', function () {
          var btn = this; U.busy(btn, true);
          (dirtyLocal ? save() : Promise.resolve()).then(function () { return S.publishProfile(loc.id); }).then(function (x) {
            U.busy(btn, false);
            if (!x.ok) return U.toast(S.message(x.code));
            U.toast(x.pending_photos ? 'Published. New photos will appear after a quick check.' : 'Published. Customers see this now.');
            ctx.render();
          });
        });
        U.$('#pf-discard').addEventListener('click', function () {
          U.dialog({ title: 'Discard your draft?', html: '<p>Your unpublished changes will be lost. The published page stays as it is.</p>',
            buttons: [{ label: 'Keep editing', value: '', ghost: true }, { label: 'Discard', value: 'go', danger: true }] }).then(function (v) {
            if (v !== 'go') return;
            clearTimeout(saveTimer);
            S.discardProfileDraft(loc.id).then(function () { ctx.render(); });
          });
        });
        U.$('#pf-full').addEventListener('click', function () {
          S.markPreviewSeen(loc.id);
          var p = JSON.parse(JSON.stringify(draft)); p.name = r.business_name; p.address = r.location.address; p.stats = r.stats;
          U.dialog({ title: 'How customers will see it', html: '<div class="pf-full">' + P.cafe(p, { label: 'Full preview', expandStory: true }) +
            '<p class="note">This is your draft. Customers see the published version until you publish.</p></div>' });
          P.paint(document.querySelector('.pf-full'));
        });
        if (wantPreview) setTimeout(function () { U.$('#pf-full').click(); }, 50);

        /* ------------------------------------------------------ tabs */
        U.$$('[data-tab]', el).forEach(function (t, i, all) {
          t.addEventListener('click', function () { show(t.getAttribute('data-tab')); });
          t.addEventListener('keydown', function (e) {
            var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null; if (j == null) return;
            e.preventDefault(); var n = all[(j + all.length) % all.length]; show(n.getAttribute('data-tab')); n.focus();
          });
        });
        function show(id) {
          U.$$('[data-tab]', el).forEach(function (t) { var on = t.getAttribute('data-tab') === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
          U.$$('.pf-panel', el).forEach(function (p) { p.hidden = p.id !== 'pp-' + id; });
          if (history.replaceState) history.replaceState(null, '', '#' + id);
        }

        /* ----------------------------------------------------- story */
        var story = U.$('#pp-story');
        story.innerHTML =
          '<div class="fld"><label for="pf-tag">Short description</label><input type="text" id="pf-tag" maxlength="80" value="' + U.esc(draft.tagline) + '"><span class="hint">One line under your name. <span id="pf-tag-n"></span></span></div>' +
          '<div class="fld"><label for="pf-story">Your story</label><textarea id="pf-story" rows="10" maxlength="1500">' + U.esc(draft.story) + '</textarea><span class="hint">Who you are, where your coffee comes from, what makes the place yours. <span id="pf-story-n"></span></span></div>' +
          '<details class="pf-tips"><summary>Tips for a good story</summary><ul><li>Start with what someone would notice walking in.</li><li>Name your roaster or bakery if you work with one.</li><li>Keep it in your own voice. Short paragraphs read best on a phone.</li></ul></details>';
        function counts() {
          U.$('#pf-tag-n').textContent = (80 - draft.tagline.length) + ' characters left.';
          U.$('#pf-story-n').textContent = (1500 - draft.story.length) + ' characters left.';
        }
        U.$('#pf-tag').addEventListener('input', function () { draft.tagline = this.value; counts(); changed(); });
        U.$('#pf-story').addEventListener('input', function () { draft.story = this.value; counts(); changed(); });
        counts();

        /* ---------------------------------------------------- photos */
        var photos = U.$('#pp-photos');
        var library = (SAMPLE ? SAMPLE.photos.slice() : []);
        function inLib(u) { return library.some(function (x) { return x.url === u; }); }
        [draft.cover].concat(draft.photos).concat(r.pending_photos).forEach(function (u) { if (u && !inLib(u)) library.push({ url: u, label: 'Your photo' }); });
        function drawPhotos() {
          photos.innerHTML =
            '<p class="note">Use your own photographs, landscape where you can. ' + (S.mode === 'supabase' ? '' : 'In this preview the sample illustrations stand in for photos. ') + 'New photos are checked by Cupd. before they appear, usually within a working day.</p>' +
            '<div class="fld"><span class="lbl">Cover photo</span><div class="pf-grid" role="radiogroup" aria-label="Cover photo">' + library.map(function (ph, i) {
              var pending = r.pending_photos.indexOf(ph.url) !== -1;
              return '<label class="pf-ph"><input type="radio" name="pf-cover" value="' + i + '"' + (draft.cover === ph.url ? ' checked' : '') + '><img src="' + U.esc(ph.url) + '" alt=""><span>' + U.esc(ph.label) + (pending ? ' · in review' : '') + '</span></label>';
            }).join('') + '</div></div>' +
            '<div class="fld"><span class="lbl">More photos <span class="hint">(the app shows up to 6)</span></span><div class="pf-grid">' + library.map(function (ph, i) {
              return '<label class="pf-ph"><input type="checkbox" value="' + i + '"' + (draft.photos.indexOf(ph.url) !== -1 ? ' checked' : '') + ' data-gal><img src="' + U.esc(ph.url) + '" alt=""><span>' + U.esc(ph.label) + '</span></label>';
            }).join('') + '</div></div>' +
            '<div class="fld"><label for="pf-up">Add a photo</label><input type="file" id="pf-up" accept="image/jpeg,image/png,image/webp"><span class="hint">JPEG, PNG or WebP. We resize large photos for you.</span><span class="err" id="pf-up-err" role="alert"></span></div>';
        }
        drawPhotos();
        photos.addEventListener('change', function (e) {
          var t = e.target;
          if (t.name === 'pf-cover') { draft.cover = library[+t.value].url; changed(); }
          else if (t.hasAttribute('data-gal')) { draft.photos = U.$$('[data-gal]:checked', photos).map(function (x) { return library[+x.value].url; }); changed(); }
          else if (t.id === 'pf-up') upload(t.files && t.files[0]);
        });
        function upload(f) {
          var err = U.$('#pf-up-err');
          if (!f) return;
          if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { err.textContent = 'Use a JPEG, PNG or WebP photo.'; return; }
          if (f.size > 15 * 1024 * 1024) { err.textContent = 'That photo is over 15 MB. Try a smaller one.'; return; }
          err.textContent = '';
          var img = new Image(), url = URL.createObjectURL(f);
          img.onload = function () {
            var k = Math.min(1, 1200 / Math.max(img.width, img.height));
            var c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            URL.revokeObjectURL(url);
            var data = c.toDataURL('image/jpeg', .78);
            library.push({ url: data, label: 'Your photo' });
            if (!draft.cover || inSample(draft.cover)) draft.cover = data; else draft.photos.push(data);
            drawPhotos(); changed();
          };
          img.onerror = function () { err.textContent = 'We couldn’t read that photo.'; };
          img.src = url;
        }
        function inSample(u) { return /^\/cafes\/assets\/photos\//.test(u); }

        /* ------------------------------------------------------ menu */
        var menu = U.$('#pp-menu');
        function money(p) { return p == null ? '' : (p / 100).toFixed(2); }
        function drawMenu() {
          menu.innerHTML = (draft.menu.length ? '' : '<p class="empty">No menu yet. Start with a section like “Coffee”.</p>') + draft.menu.map(function (sec, si) {
            return '<fieldset class="pf-sec"><legend class="sr">Section ' + (si + 1) + '</legend>' +
              '<div class="pf-sec-head"><div class="fld"><label for="ms-' + si + '">Section name</label><input type="text" id="ms-' + si + '" maxlength="40" value="' + U.esc(sec.section) + '" data-ms="' + si + '"></div>' +
              '<div class="pf-sec-tools">' + (si > 0 ? '<button type="button" class="link-btn" data-up="' + si + '">Move up</button>' : '') + '<button type="button" class="link-btn" data-del-sec="' + si + '">Remove section</button></div></div>' +
              '<table class="tbl pf-items"><thead><tr><th>Item</th><th>Price (£)</th><th>Note</th><th>Marks</th><th><span class="sr">Remove</span></th></tr></thead><tbody>' + sec.items.map(function (it, ii) {
                var id = si + '-' + ii;
                return '<tr><td><input type="text" maxlength="60" aria-label="Item name" value="' + U.esc(it.name) + '" data-mi="' + id + '" data-f="name"></td>' +
                  '<td><input type="text" inputmode="decimal" aria-label="Price" value="' + money(it.price_minor) + '" data-mi="' + id + '" data-f="price" class="pf-price"></td>' +
                  '<td><input type="text" maxlength="120" aria-label="Note" value="' + U.esc(it.note || '') + '" data-mi="' + id + '" data-f="note"></td>' +
                  '<td class="pf-tags">' + ['v', 'vg', 'gf'].map(function (t) { return '<label title="' + P.TAGS[t] + '"><input type="checkbox" value="' + t + '" data-mi="' + id + '" data-f="tag"' + ((it.tags || []).indexOf(t) !== -1 ? ' checked' : '') + '>' + t.toUpperCase() + '</label>'; }).join('') + '</td>' +
                  '<td><button type="button" class="pf-x" data-rm="' + id + '" aria-label="Remove ' + U.esc(it.name || 'item') + '">×</button></td></tr>';
              }).join('') + '</tbody></table>' +
              '<button type="button" class="link-btn" data-add="' + si + '">+ Add an item</button></fieldset>';
          }).join('') + '<button type="button" class="btn btn-ghost" id="pf-add-sec">Add a section</button>' +
          '<p class="note">V vegetarian · VG vegan · GF gluten free. Leave the price empty if it varies.</p>';
        }
        drawMenu();
        menu.addEventListener('input', function (e) {
          var t = e.target;
          if (t.hasAttribute('data-ms')) { draft.menu[+t.getAttribute('data-ms')].section = t.value; return changed(); }
          var mi = t.getAttribute('data-mi'); if (!mi || t.getAttribute('data-f') === 'tag') return;
          var ix = mi.split('-'), it = draft.menu[+ix[0]].items[+ix[1]], f = t.getAttribute('data-f');
          if (f === 'price') {
            var v = t.value.replace(/[£\s]/g, ''), ok = v === '' || /^\d{1,4}(\.\d{1,2})?$/.test(v);
            t.setAttribute('aria-invalid', String(!ok)); if (!ok) return;
            it.price_minor = v === '' ? null : Math.round(parseFloat(v) * 100);
          } else it[f] = t.value;
          changed();
        });
        menu.addEventListener('change', function (e) {
          var t = e.target; if (t.getAttribute('data-f') !== 'tag') return;
          var ix = t.getAttribute('data-mi'), parts = ix.split('-');
          draft.menu[+parts[0]].items[+parts[1]].tags = U.$$('[data-mi="' + ix + '"][data-f="tag"]:checked', menu).map(function (x) { return x.value; });
          changed();
        });
        menu.addEventListener('click', function (e) {
          var t = e.target.closest('button'); if (!t) return;
          if (t.id === 'pf-add-sec') { draft.menu.push({ section: '', items: [{ name: '', price_minor: null, note: '', tags: [] }] }); drawMenu(); changed(); U.$('#ms-' + (draft.menu.length - 1)).focus(); return; }
          if (t.hasAttribute('data-add')) { var si = +t.getAttribute('data-add'); draft.menu[si].items.push({ name: '', price_minor: null, note: '', tags: [] }); drawMenu(); changed(); var ins = U.$$('[data-mi^="' + si + '-"][data-f="name"]', menu); ins[ins.length - 1].focus(); return; }
          if (t.hasAttribute('data-rm')) { var p = t.getAttribute('data-rm').split('-'); draft.menu[+p[0]].items.splice(+p[1], 1); drawMenu(); return changed(); }
          if (t.hasAttribute('data-del-sec')) { draft.menu.splice(+t.getAttribute('data-del-sec'), 1); drawMenu(); return changed(); }
          if (t.hasAttribute('data-up')) { var i = +t.getAttribute('data-up'); var x = draft.menu.splice(i, 1)[0]; draft.menu.splice(i - 1, 0, x); drawMenu(); return changed(); }
        });

        /* ----------------------------------------------------- hours */
        var hours = U.$('#pp-hours');
        function drawHours() {
          hours.innerHTML = '<table class="tbl pf-hours"><caption class="sr">Opening hours</caption><thead><tr><th>Day</th><th>Open?</th><th>Hours</th></tr></thead><tbody>' + DAYS.map(function (k) {
            var rs = draft.hours[k] || [];
            return '<tr><th scope="row">' + NAMES[k] + '</th><td><label class="pf-open"><input type="checkbox" data-open="' + k + '"' + (rs.length ? ' checked' : '') + '> ' + (rs.length ? 'Open' : 'Closed') + '</label></td><td>' +
              (rs.length ? rs.map(function (rg, i) {
                return '<span class="pf-range"><label class="sr" for="h-' + k + i + 'a">' + NAMES[k] + ' opens</label><input type="time" id="h-' + k + i + 'a" data-h="' + k + '" data-i="' + i + '" data-e="0" value="' + rg[0] + '"> – ' +
                  '<label class="sr" for="h-' + k + i + 'b">' + NAMES[k] + ' closes</label><input type="time" id="h-' + k + i + 'b" data-h="' + k + '" data-i="' + i + '" data-e="1" value="' + rg[1] + '">' +
                  (i > 0 ? ' <button type="button" class="link-btn" data-rmr="' + k + '-' + i + '">remove</button>' : '') + '</span>';
              }).join('') + (rs.length < 2 ? '<button type="button" class="link-btn" data-split="' + k + '">+ split hours</button>' : '') : '') + '</td></tr>';
          }).join('') + '</tbody></table>' +
          '<div class="toolbar"><button type="button" class="btn btn-ghost btn-sm" id="pf-copy">Copy Monday to weekdays</button></div>' +
          '<div class="fld"><label for="pf-hnote">Note for customers</label><input type="text" id="pf-hnote" maxlength="120" value="' + U.esc(draft.hours_note || '') + '"><span class="hint">For example, “Closed 25 and 26 December.”</span></div>' +
          '<label class="chk"><input type="checkbox" id="pf-hok"' + (draft.hours_confirmed ? ' checked' : '') + '> These hours are right</label><span class="err" id="pf-h-err" role="alert"></span>';
        }
        drawHours();
        hours.addEventListener('change', function (e) {
          var t = e.target;
          if (t.hasAttribute('data-open')) { var k = t.getAttribute('data-open'); draft.hours[k] = t.checked ? [['08:00', '17:00']] : []; drawHours(); return changed(); }
          if (t.hasAttribute('data-h')) {
            var d = t.getAttribute('data-h'), i = +t.getAttribute('data-i'), rg = draft.hours[d][i].slice();
            rg[+t.getAttribute('data-e')] = t.value;
            var bad = !(rg[0] && rg[1] && rg[0] < rg[1]);
            U.$('#h-' + d + i + 'b').setAttribute('aria-invalid', String(bad));
            U.$('#pf-h-err').textContent = bad ? NAMES[d] + ': the closing time needs to be after the opening time.' : '';
            if (!bad) { draft.hours[d][i] = rg; changed(); }
            return;
          }
          if (t.id === 'pf-hok') { draft.hours_confirmed = t.checked; changed(); }
        });
        hours.addEventListener('input', function (e) { if (e.target.id === 'pf-hnote') { draft.hours_note = e.target.value; changed(); } });
        hours.addEventListener('click', function (e) {
          var t = e.target.closest('button'); if (!t) return;
          if (t.hasAttribute('data-split')) { var k = t.getAttribute('data-split'); var last = draft.hours[k][0]; draft.hours[k] = [[last[0], '12:00'], ['13:00', last[1]]]; drawHours(); return changed(); }
          if (t.hasAttribute('data-rmr')) { var p = t.getAttribute('data-rmr').split('-'); draft.hours[p[0]].splice(+p[1], 1); drawHours(); return changed(); }
          if (t.id === 'pf-copy') { ['tue', 'wed', 'thu', 'fri'].forEach(function (k) { draft.hours[k] = JSON.parse(JSON.stringify(draft.hours.mon)); }); drawHours(); changed(); U.toast('Copied Monday’s hours to Tuesday to Friday.'); }
        });

        /* ----------------------------------------------------- links */
        var links = U.$('#pp-links');
        var L = [['website', 'Website', 'url', 'https://'], ['instagram', 'Instagram', 'text', '@yourcafe'], ['tiktok', 'TikTok', 'text', '@yourcafe'], ['phone', 'Phone', 'tel', ''], ['email', 'Email for customers', 'email', '']];
        links.innerHTML = '<div class="pf-two">' + L.map(function (x) {
          var v = draft.links[x[0]] || ''; if ((x[0] === 'instagram' || x[0] === 'tiktok') && v) v = '@' + v;
          return '<div class="fld"><label for="pl-' + x[0] + '">' + x[1] + '</label><input type="' + x[2] + '" id="pl-' + x[0] + '" data-link="' + x[0] + '" value="' + U.esc(v) + '" placeholder="' + x[3] + '"><span class="err" id="pl-' + x[0] + '-e"></span></div>';
        }).join('') + '</div>' +
          '<fieldset class="fld pf-feat"><legend class="lbl">Details customers ask about</legend>' + r.features.map(function (f, i) {
            return '<label class="chk"><input type="checkbox" value="' + U.esc(f) + '"' + (draft.features.indexOf(f) !== -1 ? ' checked' : '') + '> ' + U.esc(f) + '</label>';
          }).join('') + '</fieldset>';
        var CHECK = {
          website: [/^https:\/\/\S+\.\S+$/i, 'Start with https://'], instagram: [/^[A-Za-z0-9._]{1,30}$/, 'Just the username, like @yourcafe.'],
          tiktok: [/^[A-Za-z0-9._]{2,24}$/, 'Just the username, like @yourcafe.'], phone: [/^\+?[0-9 ()-]{6,20}$/, 'Use digits, spaces and +.'], email: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'Enter an email like hello@yourcafe.com.'],
        };
        links.addEventListener('input', function (e) {
          var t = e.target, k = t.getAttribute('data-link'); if (!k) return;
          var v = t.value.trim(); if (k === 'instagram' || k === 'tiktok') v = v.replace(/^@/, '');
          var ok = !v || CHECK[k][0].test(v);
          t.setAttribute('aria-invalid', String(!ok)); U.$('#pl-' + k + '-e').textContent = ok ? '' : CHECK[k][1];
          if (!ok) return;
          if (v) draft.links[k] = v; else delete draft.links[k];
          changed();
        });
        links.addEventListener('change', function (e) {
          if (!e.target.closest('.pf-feat')) return;
          draft.features = U.$$('.pf-feat input:checked', links).map(function (x) { return x.value; });
          changed();
        });

        phone(); state();
      });
    },
  });
})();
