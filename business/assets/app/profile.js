/* Café profile: free for every approved café (contract §7, §8).
   "Save" publishes straight away: there are no drafts. Every save is
   checked against the version you started from, so two people editing at
   once can't silently overwrite each other. Photos and menu files go live
   as soon as they've uploaded. Cupd. can hide anything that breaks the
   rules; hidden items are flagged here with the reason.
   The phone is the same renderer the public pages use. */
(function () {
  'use strict';
  var App = window.CupdBizApp, U = App.U, P = window.CupdPreview, F = window.CupdProfileForm;
  var FIELD_TAB = { description: 'story', story: 'story', website_url: 'links', socials: 'links', contact_email: 'links', contact_phone: 'links',
    coffee: 'coffee', dietary_options: 'details', amenities: 'details', opening_hours: 'hours' };
  var FIELD_NAME = { description: 'short description', story: 'story', website_url: 'website', socials: 'social links', contact_email: 'email', contact_phone: 'phone number',
    coffee: 'coffee', dietary_options: 'dietary options', amenities: 'amenities', opening_hours: 'opening hours' };

  App.page({
    id: 'profile', title: 'Café profile', perm: 'profile.edit',
    render: function (ctx, el) {
      var S = ctx.S, b = ctx.business, cafeId = b.cafe_id;
      var hash = location.hash.slice(1), wantPreview = hash === 'preview';

      return S.profileGet(cafeId).then(function (r) {
        if (!r.ok) return U.error(el, r);
        var norm = function (f) { return F.toFields(F.toWork(f)); };
        var base = norm(r.fields), version = r.version, media = r.media, saving = false, form;
        var hidden = Object.keys(r.content_status).filter(function (k) { return r.content_status[k].content_status === 'hidden'; });

        el.innerHTML =
          '<div class="pf">' +
            '<div class="pf-edit">' +
              '<div class="pf-where"><span class="muted">Editing</span> <b>' + U.esc(r.cafe_name) + '</b> <span class="muted">· ' + U.esc(r.cafe_address) + '</span></div>' +
              (hidden.length ? '<div class="pf-hidden" role="note"><b>Cupd. has hidden part of your profile.</b>' + hidden.map(function (k) {
                return '<p>Your ' + U.esc(FIELD_NAME[k]) + ': ' + U.esc(r.content_status[k].reason || 'it doesn’t meet the content rules.') + '</p>';
              }).join('') + '<p class="muted">Customers can’t see it. Change it and save, or email support@cupd.co.uk if you think it’s a mistake.</p></div>' : '') +
              '<div class="pf-bar" role="status" aria-live="polite"><span class="pf-state" id="pf-state"></span><span class="pf-actions">' +
                '<button type="button" class="btn btn-ghost btn-sm" id="pf-discard">Discard changes</button><button type="button" class="btn btn-sm" id="pf-save">Save and publish</button></span></div>' +
              '<p class="pf-rule">Saved changes appear in the Cupd. app straight away. Photos and menu files go live as soon as they upload.</p>' +
              '<div id="pf-form"></div>' +
            '</div>' +
            '<aside class="pf-preview" aria-label="Preview">' +
              '<div id="pf-phone"></div>' +
              '<p class="pf-cap">How it looks in the Cupd. app · <button type="button" class="link-btn" id="pf-full">Full preview</button>' +
              (ctx.can('profile.history') ? ' · <button type="button" class="link-btn" id="pf-hist">Change history</button>' : '') + '</p>' +
            '</aside>' +
          '</div>';

        function view() {
          return { cafe_name: r.cafe_name, cafe_address: r.cafe_address, claimed: true, owner: form ? form.get() : base, stats: r.stats,
            media: media.filter(function (m) { return m.content_status !== 'hidden'; }) };
        }
        function phone() {
          U.$('#pf-phone').innerHTML = P.cafe(view(), { label: 'Preview of ' + r.cafe_name + ' in the Cupd. app' });
          P.paint(U.$('#pf-phone'));
        }
        function changedKeys() {
          var cur = form.get();
          return Object.keys(cur).filter(function (k) { return JSON.stringify(cur[k]) !== JSON.stringify(base[k]); });
        }
        function state(msg) {
          var keys = changedKeys(), errs = Object.keys(form.errors()).length, st = U.$('#pf-state');
          var txt = msg || (saving ? 'Saving…' : errs ? '⚠ Fix the highlighted ' + (errs === 1 ? 'field' : 'fields') + ' to save'
            : keys.length ? '● Unsaved changes: ' + keys.map(function (k) { return FIELD_NAME[k]; }).join(', ') : '✓ Everything is live');
          st.textContent = txt;
          st.className = 'pf-state' + (keys.length ? ' is-draft' : '') + (errs || msg ? ' is-bad' : '');
          U.$('#pf-save').disabled = saving || !keys.length || errs > 0;
          U.$('#pf-discard').disabled = saving || !keys.length;
        }
        function refreshMedia() {
          return S.profileGet(cafeId).then(function (x) { if (x.ok) { media = x.media; form.setMedia(media); phone(); } });
        }

        form = F.create(U.$('#pf-form'), {
          fields: base, media: media, tab: hash, canMedia: r.can_media,
          onChange: function () { phone(); state(); },
          onTab: function (tab) { if (history.replaceState) history.replaceState(null, '', '#' + tab); },
          confirm: function (text) {
            return U.dialog({ title: 'Remove it?', html: '<p>' + U.esc(text) + '</p>', buttons: [{ label: 'Keep it', value: '', ghost: true }, { label: 'Remove', value: 'go', danger: true }] })
              .then(function (v) { return v === 'go'; });
          },
          /* cafe_media_begin_upload → upload to storage → cafe_media_finish */
          upload: function (kind, pr) {
            return S.mediaBegin(cafeId, kind, pr.mime, pr.bytes).then(function (x) {
              if (!x.ok) return { ok: false, message: S.message(x.code) };
              return S.mediaUpload(x.path, pr.dataUrl || pr.blob, pr.name).then(function (u) {
                if (!u.ok) return { ok: false, message: S.message(u.code) };
                return S.mediaFinish(x.media_id, pr.width, pr.height).then(function (f) {
                  if (!f.ok) return { ok: false, message: S.message(f.code) };
                  return refreshMedia().then(function () { U.toast(kind === 'menu_pdf' ? 'Menu PDF added. It’s live now.' : 'Uploaded. It’s live now.'); return { ok: true }; });
                });
              });
            });
          },
          remove: function (id) { S.mediaRemove(id).then(function (x) { if (!x.ok) return U.toast(S.message(x.code)); refreshMedia(); U.toast('Removed.'); }); },
          caption: function (id, text) { S.mediaUpdate(id, text).then(function (x) { if (!x.ok) return U.toast(S.message(x.code)); refreshMedia(); U.toast('Caption saved.'); }); },
          move: function (id, dir) {
            var m = media.filter(function (x) { return x.media_id === id; })[0]; if (!m) return;
            var group = m.kind === 'gallery' ? ['gallery'] : ['menu_image', 'menu_pdf'];
            var list = media.filter(function (x) { return group.indexOf(x.kind) !== -1; }).sort(function (a, c) { return a.sort - c.sort; });
            var i = list.indexOf(m), j = i + dir;
            if (j < 0 || j >= list.length) return;
            list.splice(i, 1); list.splice(j, 0, m);
            Promise.all(list.map(function (x, n) { return x.sort === n + 1 ? null : S.mediaUpdate(x.media_id, undefined, n + 1); })).then(refreshMedia);
          },
        });

        /* cafe_profile_save(cafe, changed fields, expected version) */
        function save() {
          var keys = changedKeys();
          if (!keys.length) return;
          if (Object.keys(form.errors()).length) { form.show(form.firstErrorTab()); return state(); }
          var cur = form.get(), patch = {};
          keys.forEach(function (k) { patch[k] = cur[k]; });
          saving = true; state(); U.busy(U.$('#pf-save'), true);
          S.profileSave(cafeId, patch, version).then(function (x) {
            saving = false; U.busy(U.$('#pf-save'), false);
            if (x.ok) {
              version = x.version; keys.forEach(function (k) { base[k] = cur[k]; });
              state(); U.toast('Saved. It’s live in the Cupd. app.');
              return;
            }
            if (x.code === 'version_conflict') return conflict(keys);
            var field = /^invalid_(.+)$/.exec(x.code || '');
            if (field && FIELD_TAB[field[1]]) form.show(FIELD_TAB[field[1]]);
            state('⚠ Not saved: ' + S.message(x.code));
          });
        }
        /* Someone else saved since this page loaded. */
        function conflict(keys) {
          S.profileGet(cafeId).then(function (latest) {
            if (!latest.ok) return state('⚠ Not saved: ' + S.message(latest.code));
            var theirs = norm(latest.fields), clash = keys.filter(function (k) { return JSON.stringify(theirs[k]) !== JSON.stringify(base[k]); });
            var mine = form.get();
            U.dialog({
              title: 'Someone else saved changes',
              html: '<p>Another member of your team saved the profile while you were editing.</p>' +
                (clash.length ? '<p>You both changed: <b>' + U.esc(clash.map(function (k) { return FIELD_NAME[k]; }).join(', ')) + '</b>. Saving yours replaces theirs for those parts.</p>'
                  : '<p>You changed different parts, so saving yours keeps their changes too.</p>'),
              buttons: [{ label: 'Load their version', value: 'theirs', ghost: true }, { label: 'Save mine', value: 'mine' }],
            }).then(function (v) {
              base = theirs; version = latest.version; media = latest.media; form.setMedia(media);
              var merged = JSON.parse(JSON.stringify(theirs));
              keys.forEach(function (k) { merged[k] = mine[k]; });
              if (v === 'theirs') { form.set(theirs); phone(); state(); U.toast('Loaded the latest version.'); return; }
              form.set(merged); phone();
              if (v === 'mine') save(); else state();
            });
          });
        }
        U.$('#pf-save').addEventListener('click', save);
        U.$('#pf-discard').addEventListener('click', function () {
          U.dialog({ title: 'Discard your changes?', html: '<p>Your unsaved changes will be lost. Your live profile stays as it is.</p>',
            buttons: [{ label: 'Keep editing', value: '', ghost: true }, { label: 'Discard', value: 'go', danger: true }] }).then(function (v) {
            if (v !== 'go') return;
            form.set(base); phone(); state();
          });
        });
        window.addEventListener('beforeunload', function (e) { if (form && U.$('#pf-form') && changedKeys().length) { e.preventDefault(); e.returnValue = ''; } });

        U.$('#pf-full').addEventListener('click', function () {
          try { localStorage.setItem('cupd-preview-seen:' + cafeId, '1'); } catch (e) {}
          U.dialog({ title: 'How customers see it', html: '<div class="pf-full">' + P.cafe(view(), { label: 'Full preview', expandStory: true }) +
            '<p class="note">' + (changedKeys().length ? 'This includes your unsaved changes.' : 'This is your live profile.') + ' Customers see it in the Cupd. app when they’re signed in.</p></div>' });
          P.paint(document.querySelector('.pf-full'));
        });
        var hb = U.$('#pf-hist');
        if (hb) hb.addEventListener('click', function () {
          S.profileHistory(cafeId, 50).then(function (h) {
            if (!h.ok) return U.toast(S.message(h.code));
            U.dialog({ title: 'Change history', drawer: true, html: h.revisions.length ? '<ol class="pf-hist">' + h.revisions.map(function (x) {
              return '<li><span><b>@' + U.esc(x.actor_username) + '</b> changed ' + U.esc(x.changed_fields.map(function (k) { return FIELD_NAME[k] || k; }).join(', ')) + '</span><span class="muted">' + U.esc(U.when(x.created_at)) + '</span></li>';
            }).join('') + '</ol>' : '<p class="muted">No changes yet.</p>' });
          });
        });

        phone(); state();
        if (wantPreview) setTimeout(function () { U.$('#pf-full').click(); }, 50);
      });
    },
  });
})();
