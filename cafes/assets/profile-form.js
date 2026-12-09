/* ==========================================================================
   Café profile form (contract §7 and §8)
   --------------------------------------------------------------------------
   One form for the café profile, used by the dashboard editor and by the
   public demo, so the demo is the real editor. It edits a working copy
   and reports the normalised fields plus any errors; it never saves.
   Saving, uploading and removing media are done by the page that uses it,
   through the callbacks it's given.

   The checks mirror the server's (contract §7). The server checks again
   and is the one that counts.

     var form = CupdProfileForm.create(root, {
       fields, media, tab, canMedia, samples,
       onChange(fields, errors),
       upload(kind, prepared) → Promise<{ ok, message? }>,
       remove(mediaId), caption(mediaId, text), move(mediaId, dir),
       confirm(text) → Promise<bool>
     });
     form.get() · form.errors() · form.set(fields) · form.setMedia(media) · form.show(tab)

   No inline styles or handlers (CSP-safe).
   ========================================================================== */
(function () {
  'use strict';
  var P = window.CupdPreview, esc = P.esc;

  var L = { description: 600, story: 2000, url: 200, email: 254, phone: 20, roasters: 5, beans: 10, roasterName: 60, beanName: 80, origin: 60, notes: 140, hoursNotes: 140, caption: 140, gallery: 24, menus: 10, slots: 3 };
  var HANDLE = /^[A-Za-z0-9._]{1,30}$/;
  var HTTPS = /^https:\/\/[^\s/$.?#][^\s]*$/i;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var PHONE = /^(\+44\s?|0)[0-9 ]{9,13}$/;
  var HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
  var TABS = [['story', 'Story'], ['photos', 'Photos'], ['menu', 'Menu'], ['coffee', 'Coffee'], ['details', 'Dietary & amenities'], ['hours', 'Opening hours'], ['links', 'Links & contact']];
  var SOCIALS = [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['facebook', 'Facebook'], ['x', 'X']];
  var IMG = ['image/jpeg', 'image/png', 'image/webp'];
  var MB = 1024 * 1024;

  function copy(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function t(v) { return v == null ? '' : String(v).trim(); }
  function $(s, r) { return r.querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call(r.querySelectorAll(s)); }
  var uid = 0;

  /* ------------------------------------------------- working copy ⇄ fields */
  function toWork(f) {
    f = f || {};
    var h = f.opening_hours || {}, byDay = {};
    for (var d = 1; d <= 7; d++) byDay[d] = [];
    (h.weekly || []).forEach(function (x) { if (byDay[x.day]) byDay[x.day].push({ opens: x.opens, closes: x.closes }); });
    var so = f.socials || {}, co = f.coffee || {};
    return {
      description: f.description || '', story: f.story || '', website_url: f.website_url || '',
      socials: { instagram: so.instagram || '', tiktok: so.tiktok || '', facebook: so.facebook || '', x: so.x || '' },
      contact_email: f.contact_email || '', contact_phone: f.contact_phone || '',
      roasters: copy(co.roasters || []).map(function (r) { return { name: r.name || '', website_url: r.website_url || '' }; }),
      beans: copy(co.beans || []).map(function (b) { return { name: b.name || '', roaster: b.roaster || '', origin: b.origin || '', notes: b.notes || '' }; }),
      dietary_options: (f.dietary_options || []).slice(), amenities: (f.amenities || []).slice(),
      hours: byDay, hours_notes: h.notes || '',
    };
  }
  function blankRow(r) { return Object.keys(r).every(function (k) { return !t(r[k]); }); }
  function toFields(w) {
    var so = {}, any = false;
    SOCIALS.forEach(function (s) { var v = t(w.socials[s[0]]).replace(/^@/, ''); so[s[0]] = v || null; if (v) any = true; });
    var roasters = w.roasters.filter(function (r) { return !blankRow(r); }).map(function (r) { return { name: t(r.name) || null, website_url: t(r.website_url) || null }; });
    var beans = w.beans.filter(function (b) { return !blankRow(b); }).map(function (b) { return { name: t(b.name) || null, roaster: t(b.roaster) || null, origin: t(b.origin) || null, notes: t(b.notes) || null }; });
    var weekly = [];
    for (var d = 1; d <= 7; d++) w.hours[d].forEach(function (x) { weekly.push({ day: d, opens: x.opens, closes: x.closes }); });
    var notes = t(w.hours_notes) || null;
    return {
      description: t(w.description) || null,
      story: t(w.story) || null,
      website_url: t(w.website_url) || null,
      socials: any ? so : null,
      contact_email: t(w.contact_email) || null,
      contact_phone: t(w.contact_phone) || null,
      coffee: roasters.length || beans.length ? { roasters: roasters, beans: beans } : null,
      dietary_options: w.dietary_options.length ? Object.keys(P.DIETARY).filter(function (k) { return w.dietary_options.indexOf(k) !== -1; }) : null,
      amenities: w.amenities.length ? Object.keys(P.AMENITIES).filter(function (k) { return w.amenities.indexOf(k) !== -1; }) : null,
      opening_hours: weekly.length || notes ? { weekly: weekly, notes: notes } : null,
    };
  }

  /* ------------------------------------------------------------ checks */
  var TAB_OF = function (key) {
    if (/^(description|story)$/.test(key)) return 'story';
    if (/^coffee/.test(key)) return 'coffee';
    if (/^hours/.test(key)) return 'hours';
    return 'links';
  };
  function check(w, f) {
    var e = {};
    if ((f.description || '').length > L.description) e.description = 'Keep it to ' + L.description + ' characters.';
    if ((f.story || '').length > L.story) e.story = 'Keep your story to 2,000 characters.';
    if (f.website_url && (!HTTPS.test(f.website_url) || f.website_url.length > L.url)) e.website_url = 'Start with https://, for example https://yourcafe.co.uk';
    SOCIALS.forEach(function (s) { var v = t(w.socials[s[0]]).replace(/^@/, ''); if (v && !HANDLE.test(v)) e['socials.' + s[0]] = 'Just the handle: letters, numbers, dots and underscores, up to 30 characters.'; });
    if (f.contact_email && (!EMAIL.test(f.contact_email) || f.contact_email.length > L.email)) e.contact_email = 'Enter an email address like hello@yourcafe.co.uk.';
    if (f.contact_phone && (!PHONE.test(f.contact_phone) || f.contact_phone.length > L.phone)) e.contact_phone = 'Enter a UK number, like 028 9000 0000 or +44 28 9000 0000.';
    w.roasters.forEach(function (r, i) {
      if (blankRow(r)) return;
      if (!t(r.name)) e['coffee.r' + i + '.name'] = 'Give the roaster a name.';
      else if (t(r.name).length > L.roasterName) e['coffee.r' + i + '.name'] = 'Keep it to ' + L.roasterName + ' characters.';
      if (t(r.website_url) && (!HTTPS.test(t(r.website_url)) || t(r.website_url).length > L.url)) e['coffee.r' + i + '.website_url'] = 'Start with https://';
    });
    w.beans.forEach(function (b, i) {
      if (blankRow(b)) return;
      if (!t(b.name)) e['coffee.b' + i + '.name'] = 'Give the coffee a name.';
      else if (t(b.name).length > L.beanName) e['coffee.b' + i + '.name'] = 'Keep it to ' + L.beanName + ' characters.';
      if (t(b.roaster).length > L.roasterName) e['coffee.b' + i + '.roaster'] = 'Keep it to ' + L.roasterName + ' characters.';
      if (t(b.origin).length > L.origin) e['coffee.b' + i + '.origin'] = 'Keep it to ' + L.origin + ' characters.';
      if (t(b.notes).length > L.notes) e['coffee.b' + i + '.notes'] = 'Keep it to ' + L.notes + ' characters.';
    });
    for (var d = 1; d <= 7; d++) w.hours[d].forEach(function (x, i) {
      if (!HHMM.test(x.opens || '') || !HHMM.test(x.closes || '')) e['hours.' + d + '.' + i] = 'Add an opening and a closing time.';
      else if (x.opens === x.closes) e['hours.' + d + '.' + i] = 'Opening and closing can’t be the same time.';
    });
    if (t(w.hours_notes).length > L.hoursNotes) e.hours_notes = 'Keep the note to ' + L.hoursNotes + ' characters.';
    return e;
  }

  /* ------------------------------------------------- preparing uploads
     Photos are resized in the browser before upload (contract §8): longest
     side 2048px; covers fit 2400×1200; logos are cropped square, at least
     256px. Re-encoding also drops the photo's location data. */
  function encode(canvas) {
    var webp = canvas.toDataURL('image/webp', 0.86);
    return webp.indexOf('data:image/webp') === 0 ? { url: webp, mime: 'image/webp' } : { url: canvas.toDataURL('image/jpeg', 0.86), mime: 'image/jpeg' };
  }
  function bytesOf(dataUrl) { var b = dataUrl.split(',')[1] || ''; return Math.floor(b.length * 3 / 4) - (b.slice(-2) === '==' ? 2 : b.slice(-1) === '=' ? 1 : 0); }
  function toBlob(dataUrl, mime) {
    var bin = atob(dataUrl.split(',')[1]), a = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    return new Blob([a], { type: mime });
  }
  function prepare(file, kind) {
    return new Promise(function (resolve) {
      if (!file) return resolve({ ok: false, code: 'invalid_mime' });
      if (kind === 'menu_pdf') {
        if (file.type !== 'application/pdf') return resolve({ ok: false, code: 'invalid_mime' });
        if (file.size > 10 * MB) return resolve({ ok: false, code: 'too_large' });
        return resolve({ ok: true, blob: file, mime: 'application/pdf', bytes: file.size, name: file.name, width: null, height: null, dataUrl: null });
      }
      if (IMG.indexOf(file.type) === -1) return resolve({ ok: false, code: 'invalid_mime' });
      if (file.size > 40 * MB) return resolve({ ok: false, code: 'too_large' });
      var url = URL.createObjectURL(file), im = new Image();
      im.onerror = function () { URL.revokeObjectURL(url); resolve({ ok: false, code: 'invalid_mime' }); };
      im.onload = function () {
        URL.revokeObjectURL(url);
        var w = im.naturalWidth, h = im.naturalHeight, sx = 0, sy = 0, sw = w, sh = h, tw, th;
        if (kind === 'logo') {
          var side = Math.min(w, h);
          if (side < 256) return resolve({ ok: false, code: 'logo_too_small' });
          sx = (w - side) / 2; sy = (h - side) / 2; sw = sh = side;
          tw = th = Math.min(side, 1024);
        } else {
          var maxW = kind === 'cover' ? 2400 : 2048, maxH = kind === 'cover' ? 1200 : 2048;
          var k = Math.min(1, maxW / w, maxH / h);
          tw = Math.round(w * k); th = Math.round(h * k);
        }
        var c = document.createElement('canvas'); c.width = tw; c.height = th;
        c.getContext('2d').drawImage(im, sx, sy, sw, sh, 0, 0, tw, th);
        var out = encode(c), bytes = bytesOf(out.url);
        if (bytes > 5 * MB) return resolve({ ok: false, code: 'too_large' });
        resolve({ ok: true, dataUrl: out.url, blob: toBlob(out.url, out.mime), mime: out.mime, bytes: bytes, width: tw, height: th, name: file.name });
      };
      im.src = url;
    });
  }
  var PREP_MSG = {
    invalid_mime: 'Photos need to be JPEG, PNG or WebP. Menus can also be PDFs.',
    too_large: 'That file is too big. Photos can be up to 5 MB after resizing and PDFs up to 10 MB.',
    logo_too_small: 'Logos need to be at least 256 pixels on the shorter side.',
  };

  /* ------------------------------------------------------------- render */
  function counter(key, max) { return '<span class="pfm-count" data-count="' + key + '" data-max="' + max + '"></span>'; }
  function errSlot(key) { return '<span class="pfm-err" data-err="' + esc(key) + '" role="alert"></span>'; }
  function input(id, key, label, val, o) {
    o = o || {};
    return '<div class="pfm-f' + (o.cls ? ' ' + o.cls : '') + '"><label for="' + id + '">' + esc(label) + '</label>' +
      (o.prefix ? '<span class="pfm-pre"><i aria-hidden="true">' + esc(o.prefix) + '</i>' : '') +
      '<input id="' + id + '" type="' + (o.type || 'text') + '" data-k="' + esc(key) + '" value="' + esc(val) + '"' + (o.max ? ' maxlength="' + (o.max + 20) + '"' : '') +
      (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + (o.mode ? ' inputmode="' + o.mode + '"' : '') + (o.auto ? ' autocomplete="' + o.auto + '"' : ' autocomplete="off"') + ' aria-describedby="' + id + '-e">' +
      (o.prefix ? '</span>' : '') + (o.hint ? '<span class="pfm-hint">' + esc(o.hint) + '</span>' : '') +
      '<span class="pfm-err" id="' + id + '-e" data-err="' + esc(key) + '" role="alert"></span></div>';
  }

  function create(root, o) {
    var id = 'pfm' + (++uid);
    var w = toWork(o.fields), media = (o.media || []).slice(), busy = {}, mediaErr = {};
    var canMedia = o.canMedia !== false;
    var current = TABS.some(function (x) { return x[0] === o.tab; }) ? o.tab : 'story';

    root.classList.add('pfm');
    root.innerHTML =
      '<div class="pfm-tabs" role="tablist" aria-label="Profile sections">' + TABS.map(function (x) {
        return '<button type="button" role="tab" id="' + id + '-t-' + x[0] + '" aria-controls="' + id + '-p-' + x[0] + '" aria-selected="' + (x[0] === current) + '"' + (x[0] === current ? '' : ' tabindex="-1"') + ' data-tab="' + x[0] + '">' + x[1] + '<i class="pfm-dot" data-dot="' + x[0] + '" hidden aria-label="has a problem"></i></button>';
      }).join('') + '</div>' +
      TABS.map(function (x) { return '<section class="pfm-panel" role="tabpanel" id="' + id + '-p-' + x[0] + '" aria-labelledby="' + id + '-t-' + x[0] + '"' + (x[0] === current ? '' : ' hidden') + ' data-panel="' + x[0] + '"></section>'; }).join('');

    function panel(name) { return $('[data-panel="' + name + '"]', root); }

    /* story */
    function drawStory() {
      panel('story').innerHTML =
        '<div class="pfm-f"><label for="' + id + '-desc">Short description</label><textarea id="' + id + '-desc" rows="3" data-k="description" aria-describedby="' + id + '-desc-e">' + esc(w.description) + '</textarea>' + counter('description', L.description) +
          '<span class="pfm-hint">Shown under your name. What should someone know in five seconds?</span><span class="pfm-err" id="' + id + '-desc-e" data-err="description" role="alert"></span></div>' +
        '<div class="pfm-f"><label for="' + id + '-story">Your story</label><textarea id="' + id + '-story" rows="9" data-k="story" aria-describedby="' + id + '-story-e">' + esc(w.story) + '</textarea>' + counter('story', L.story) +
          '<span class="pfm-hint">Who you are, where your coffee comes from, what you bake. Long stories show a “read more” link.</span><span class="pfm-err" id="' + id + '-story-e" data-err="story" role="alert"></span></div>';
    }

    /* photos + menu */
    function of(kind) { return media.filter(function (m) { return m.kind === kind; }).sort(function (a, b) { return a.sort - b.sort; }); }
    function tile(m, opts) {
      var hidden = m.content_status === 'hidden';
      var pic = m.kind === 'menu_pdf' ? '<span class="pfm-pdf"><b>PDF</b>' + esc(m.file_name || m.caption || 'Menu') + '</span>' : (P.safeUrl(m.url) ? '<img src="' + esc(m.url) + '" alt="">' : '<span class="pfm-pdf">Photo</span>');
      return '<li class="pfm-tile' + (hidden ? ' is-hidden' : '') + '" data-media="' + esc(m.media_id) + '">' + pic +
        (hidden ? '<span class="pfm-flag">Hidden by Cupd.' + (m.hidden_reason ? ': ' + esc(m.hidden_reason) : '') + '</span>' : '') +
        (opts.caption && canMedia ? '<label class="pfm-sr" for="' + id + '-c-' + esc(m.media_id) + '">Caption</label><input class="pfm-cap" id="' + id + '-c-' + esc(m.media_id) + '" data-caption="' + esc(m.media_id) + '" maxlength="' + L.caption + '" placeholder="Add a caption" value="' + esc(m.caption || '') + '">' : (m.caption ? '<span class="pfm-capt">' + esc(m.caption) + '</span>' : '')) +
        (canMedia ? '<span class="pfm-tools">' +
          (opts.order ? '<button type="button" data-move="' + esc(m.media_id) + '" data-dir="-1" aria-label="Move earlier">←</button><button type="button" data-move="' + esc(m.media_id) + '" data-dir="1" aria-label="Move later">→</button>' : '') +
          '<button type="button" data-remove="' + esc(m.media_id) + '">Remove</button></span>' : '') + '</li>';
    }
    function adder(kind, label, accept, multiple) {
      if (!canMedia) return '';
      return '<label class="pfm-add' + (busy[kind] ? ' is-busy' : '') + '"><input class="pfm-sr" type="file" accept="' + accept + '" data-upload="' + kind + '"' + (multiple ? ' multiple' : '') + (busy[kind] ? ' disabled' : '') + '><span>' + (busy[kind] ? 'Uploading…' : esc(label)) + '</span></label>';
    }
    function samples(kind) {
      if (!o.samples || !canMedia) return '';
      return '<div class="pfm-samples"><span class="pfm-hint">Or use a sample photo:</span>' + o.samples.map(function (s, i) {
        return '<button type="button" class="pfm-sample" data-sample="' + i + '" data-kind="' + kind + '"><img src="' + esc(s.url) + '" alt=""><span>' + esc(s.label) + '</span></button>';
      }).join('') + '</div>';
    }
    function group(kind, title, hint, list, opts, add) {
      return '<fieldset class="pfm-group"><legend>' + esc(title) + '</legend>' + (hint ? '<p class="pfm-hint">' + esc(hint) + '</p>' : '') +
        (list.length ? '<ul class="pfm-tiles' + (opts.wide ? ' is-wide' : '') + '">' + list.map(function (m) { return tile(m, opts); }).join('') + '</ul>' : '<p class="pfm-empty">' + esc(opts.empty) + '</p>') +
        add + '<span class="pfm-err" role="alert" data-merr="' + kind + '">' + esc(mediaErr[kind] || '') + '</span></fieldset>';
    }
    function drawPhotos() {
      var gal = of('gallery');
      panel('photos').innerHTML = (canMedia ? '' : '<p class="pfm-note">Your role can’t change photos. An owner or editor with media access can.</p>') +
        group('cover', 'Cover photo', 'The wide photo at the top of your page. It’s resized to fit 2400 × 1200.', of('cover'), { wide: true, empty: 'No cover photo yet.' },
          adder('cover', of('cover').length ? 'Replace the cover photo' : 'Upload a cover photo', IMG.join(','), false) + samples('cover')) +
        group('logo', 'Logo', 'Square, at least 256 pixels. It’s cropped to a circle in the app.', of('logo'), { empty: 'No logo yet.' },
          adder('logo', of('logo').length ? 'Replace the logo' : 'Upload a logo', IMG.join(','), false)) +
        group('gallery', 'Photos (' + gal.length + ' of ' + L.gallery + ')', 'The first six show on your page. Customers can open the rest.', gal, { caption: true, order: true, empty: 'No photos yet.' },
          gal.length < L.gallery ? adder('gallery', 'Add photos', IMG.join(','), true) + samples('gallery') : '<p class="pfm-hint">You’ve added the maximum of 24 photos. Remove one to add another.</p>');
    }
    function drawMenu() {
      var menus = media.filter(function (m) { return m.kind === 'menu_image' || m.kind === 'menu_pdf'; }).sort(function (a, b) { return a.sort - b.sort; });
      panel('menu').innerHTML = (canMedia ? '' : '<p class="pfm-note">Your role can’t change the menu files.</p>') +
        group('menu', 'Menu (' + menus.length + ' of ' + L.menus + ')', 'Add photos of your menu board or a PDF. Customers tap to open them, so you don’t need to type out prices.', menus,
          { caption: true, order: true, empty: 'No menu yet.' },
          menus.length < L.menus ? adder('menu', 'Add a menu photo or PDF', IMG.concat(['application/pdf']).join(','), true) : '<p class="pfm-hint">You’ve added the maximum of 10 menu files. Remove one to add another.</p>');
    }

    /* coffee */
    function drawCoffee() {
      var names = w.roasters.map(function (r) { return t(r.name); }).filter(Boolean);
      panel('coffee').innerHTML =
        '<fieldset class="pfm-group"><legend>Roasters (' + w.roasters.length + ' of ' + L.roasters + ')</legend><p class="pfm-hint">Who roasts your coffee. Leave this empty if you’d rather not say.</p>' +
          w.roasters.map(function (r, i) {
            return '<div class="pfm-row" data-row="r' + i + '">' + input(id + '-rn' + i, 'coffee.r' + i + '.name', 'Roaster', r.name, { max: L.roasterName }) +
              input(id + '-ru' + i, 'coffee.r' + i + '.website_url', 'Website (optional)', r.website_url, { type: 'url', ph: 'https://', max: L.url }) +
              '<button type="button" class="pfm-x" data-del="roasters" data-i="' + i + '" aria-label="Remove roaster ' + (i + 1) + '">Remove</button></div>';
          }).join('') +
          (w.roasters.length < L.roasters ? '<button type="button" class="pfm-more" data-addrow="roasters">Add a roaster</button>' : '') + '</fieldset>' +
        '<fieldset class="pfm-group"><legend>Coffees (' + w.beans.length + ' of ' + L.beans + ')</legend><p class="pfm-hint">What’s in the hopper: your house espresso, guest filters, decaf.</p>' +
          '<datalist id="' + id + '-roasters">' + names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist>' +
          w.beans.map(function (b, i) {
            return '<div class="pfm-row pfm-bean" data-row="b' + i + '">' + input(id + '-bn' + i, 'coffee.b' + i + '.name', 'Coffee', b.name, { max: L.beanName, ph: 'House espresso' }) +
              '<div class="pfm-f"><label for="' + id + '-br' + i + '">Roaster</label><input id="' + id + '-br' + i + '" list="' + id + '-roasters" data-k="coffee.b' + i + '.roaster" value="' + esc(b.roaster) + '" autocomplete="off" aria-describedby="' + id + '-br' + i + '-e"><span class="pfm-err" id="' + id + '-br' + i + '-e" data-err="coffee.b' + i + '.roaster" role="alert"></span></div>' +
              input(id + '-bo' + i, 'coffee.b' + i + '.origin', 'Origin', b.origin, { max: L.origin, ph: 'Ethiopia' }) +
              input(id + '-bt' + i, 'coffee.b' + i + '.notes', 'Tasting notes', b.notes, { max: L.notes, ph: 'Peach, jasmine', cls: 'pfm-wide' }) +
              '<button type="button" class="pfm-x" data-del="beans" data-i="' + i + '" aria-label="Remove coffee ' + (i + 1) + '">Remove</button></div>';
          }).join('') +
          (w.beans.length < L.beans ? '<button type="button" class="pfm-more" data-addrow="beans">Add a coffee</button>' : '') + '</fieldset>';
    }

    /* dietary + amenities */
    function checks(list, key, sel) {
      return '<div class="pfm-checks">' + Object.keys(list).map(function (k) {
        return '<label class="pfm-check"><input type="checkbox" data-set="' + key + '" value="' + k + '"' + (sel.indexOf(k) !== -1 ? ' checked' : '') + '><span>' + esc(list[k]) + '</span></label>';
      }).join('') + '</div>';
    }
    function drawDetails() {
      panel('details').innerHTML =
        '<fieldset class="pfm-group"><legend>Dietary options</legend><p class="pfm-hint">Tick what you always have. Customers filter by these.</p>' + checks(P.DIETARY, 'dietary_options', w.dietary_options) + '</fieldset>' +
        '<fieldset class="pfm-group"><legend>Amenities</legend>' + checks(P.AMENITIES, 'amenities', w.amenities) + '</fieldset>';
    }

    /* hours */
    function drawHours() {
      var rows = '';
      for (var d = 1; d <= 7; d++) {
        var sl = w.hours[d], name = P.DAY_NAMES[d];
        rows += '<div class="pfm-day" data-day="' + d + '"><div class="pfm-dayhead"><b>' + name + '</b>' +
          '<label class="pfm-switch"><input type="checkbox" data-open="' + d + '"' + (sl.length ? ' checked' : '') + '><span>' + (sl.length ? 'Open' : 'Closed') + '</span></label></div>' +
          (sl.length ? '<div class="pfm-slots">' + sl.map(function (x, i) {
            var over = HHMM.test(x.opens) && HHMM.test(x.closes) && x.closes < x.opens;
            return '<div class="pfm-slot"><label class="pfm-sr" for="' + id + '-o' + d + i + '">' + name + ' opens</label><input type="time" id="' + id + '-o' + d + i + '" data-slot="' + d + '.' + i + '" data-end="opens" value="' + esc(x.opens) + '">' +
              '<span aria-hidden="true">to</span><label class="pfm-sr" for="' + id + '-c' + d + i + '">' + name + ' closes</label><input type="time" id="' + id + '-c' + d + i + '" data-slot="' + d + '.' + i + '" data-end="closes" value="' + esc(x.closes) + '" aria-describedby="' + id + '-h' + d + i + '">' +
              (over ? '<span class="pfm-tag">closes after midnight</span>' : '') +
              (sl.length > 1 ? '<button type="button" class="pfm-x" data-delslot="' + d + '.' + i + '" aria-label="Remove these hours">Remove</button>' : '') +
              '<span class="pfm-err" id="' + id + '-h' + d + i + '" data-err="hours.' + d + '.' + i + '" role="alert"></span></div>';
          }).join('') + (sl.length < L.slots ? '<button type="button" class="pfm-more" data-addslot="' + d + '">Add a break or second session</button>' : '') + '</div>' : '') + '</div>';
      }
      panel('hours').innerHTML =
        '<p class="pfm-hint">If you close after midnight, set the closing time on the same row, for example 18:00 to 01:00.</p>' +
        '<div class="pfm-copy"><button type="button" class="pfm-more" data-copyweek>Copy Monday to Tuesday–Friday</button></div>' +
        '<div class="pfm-week">' + rows + '</div>' +
        input(id + '-hn', 'hours_notes', 'Note for customers', w.hours_notes, { max: L.hoursNotes, ph: 'Closed 25 and 26 December.', hint: 'Holidays or anything unusual. Up to 140 characters.' });
    }

    /* links */
    function drawLinks() {
      panel('links').innerHTML =
        '<div class="pfm-grid">' + input(id + '-web', 'website_url', 'Website', w.website_url, { type: 'url', ph: 'https://', max: L.url, auto: 'url' }) +
        SOCIALS.map(function (s) { return input(id + '-s-' + s[0], 'socials.' + s[0], s[1], w.socials[s[0]], { prefix: '@', ph: 'yourcafe', max: 30 }); }).join('') +
        input(id + '-ph', 'contact_phone', 'Phone', w.contact_phone, { type: 'tel', ph: '028 9000 0000', max: L.phone, mode: 'tel' }) +
        input(id + '-em', 'contact_email', 'Email for customers', w.contact_email, { type: 'email', ph: 'hello@yourcafe.co.uk', max: L.email, mode: 'email' }) + '</div>' +
        '<p class="pfm-hint">Anyone using Cupd. can see these. Leave out anything you don’t want public.</p>';
    }

    var DRAW = { story: drawStory, photos: drawPhotos, menu: drawMenu, coffee: drawCoffee, details: drawDetails, hours: drawHours, links: drawLinks };
    Object.keys(DRAW).forEach(function (k) { DRAW[k](); });

    /* ---------------------------------------------------- state + paint */
    var errs = {};
    function paint() {
      var f = toFields(w);
      errs = check(w, f);
      $$('[data-err]', root).forEach(function (s) {
        var k = s.getAttribute('data-err'), m = errs[k] || '';
        if (s.textContent !== m) s.textContent = m;
      });
      $$('[data-k], [data-slot]', root).forEach(function (i) {
        var k = i.getAttribute('data-k') || ('hours.' + i.getAttribute('data-slot'));
        if (errs[k]) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      });
      $$('[data-count]', root).forEach(function (c) {
        var k = c.getAttribute('data-count'), max = +c.getAttribute('data-max'), left = max - (w[k] || '').length;
        c.textContent = left >= 0 ? left.toLocaleString('en-GB') + ' characters left' : (-left).toLocaleString('en-GB') + ' too many';
        c.classList.toggle('is-over', left < 0);
      });
      var bad = {};
      Object.keys(errs).forEach(function (k) { bad[TAB_OF(k)] = true; });
      $$('[data-dot]', root).forEach(function (d) { d.hidden = !bad[d.getAttribute('data-dot')]; });
      return f;
    }
    function changed() { var f = paint(); if (o.onChange) o.onChange(f, errs); }

    function setPath(key, v) {
      var m;
      if ((m = /^socials\.(\w+)$/.exec(key))) w.socials[m[1]] = v;
      else if ((m = /^coffee\.([rb])(\d+)\.(\w+)$/.exec(key))) (m[1] === 'r' ? w.roasters : w.beans)[+m[2]][m[3]] = v;
      else w[key] = v;
    }

    /* ----------------------------------------------------------- events */
    root.addEventListener('input', function (e) {
      var x = e.target;
      if (x.hasAttribute('data-k')) { setPath(x.getAttribute('data-k'), x.value); changed(); }
      else if (x.hasAttribute('data-slot')) {
        var s = x.getAttribute('data-slot').split('.'), slot = w.hours[+s[0]][+s[1]];
        slot[x.getAttribute('data-end')] = x.value;
        var tag = x.parentNode.querySelector('.pfm-tag'), over = HHMM.test(slot.opens) && HHMM.test(slot.closes) && slot.closes < slot.opens;
        if (over && !tag) { var sp = document.createElement('span'); sp.className = 'pfm-tag'; sp.textContent = 'closes after midnight'; x.parentNode.insertBefore(sp, x.parentNode.querySelector('.pfm-x, .pfm-err')); }
        if (!over && tag) tag.remove();
        changed();
      }
    });
    root.addEventListener('change', function (e) {
      var x = e.target;
      if (x.hasAttribute('data-set')) {
        var key = x.getAttribute('data-set');
        w[key] = $$('[data-set="' + key + '"]:checked', root).map(function (c) { return c.value; });
        changed();
      } else if (x.hasAttribute('data-open')) {
        var d = +x.getAttribute('data-open');
        var prev = d > 1 && w.hours[d - 1].length ? w.hours[d - 1][0] : { opens: '08:00', closes: '17:00' };
        w.hours[d] = x.checked ? [{ opens: prev.opens, closes: prev.closes }] : [];
        drawHours(); changed();
        var again = $('[data-open="' + d + '"]', root); if (again) again.focus();
      } else if (x.hasAttribute('data-upload')) {
        upload(x.getAttribute('data-upload'), Array.prototype.slice.call(x.files || []));
        x.value = '';
      } else if (x.hasAttribute('data-caption') && o.caption) {
        var v = t(x.value);
        if (v.length > L.caption) return;
        o.caption(x.getAttribute('data-caption'), v || null);
      }
    });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !root.contains(b)) return;
      if (b.hasAttribute('data-tab')) return show(b.getAttribute('data-tab'));
      if (b.hasAttribute('data-addrow')) {
        var list = b.getAttribute('data-addrow');
        w[list].push(list === 'roasters' ? { name: '', website_url: '' } : { name: '', roaster: names1(), origin: '', notes: '' });
        drawCoffee(); changed();
        var rows = $$('[data-row^="' + (list === 'roasters' ? 'r' : 'b') + '"] input', root); if (rows.length) $$('[data-row="' + (list === 'roasters' ? 'r' : 'b') + (w[list].length - 1) + '"] input', root)[0].focus();
        return;
      }
      if (b.hasAttribute('data-del')) { w[b.getAttribute('data-del')].splice(+b.getAttribute('data-i'), 1); drawCoffee(); changed(); return; }
      if (b.hasAttribute('data-addslot')) {
        var d = +b.getAttribute('data-addslot'), last = w.hours[d][w.hours[d].length - 1];
        w.hours[d].push({ opens: last ? last.closes : '12:00', closes: '17:00' }); drawHours(); changed(); return;
      }
      if (b.hasAttribute('data-delslot')) { var p = b.getAttribute('data-delslot').split('.'); w.hours[+p[0]].splice(+p[1], 1); drawHours(); changed(); return; }
      if (b.hasAttribute('data-copyweek')) {
        for (var k = 2; k <= 5; k++) w.hours[k] = copy(w.hours[1]);
        drawHours(); changed(); return;
      }
      if (b.hasAttribute('data-remove') && o.remove) {
        var mid = b.getAttribute('data-remove');
        (o.confirm ? o.confirm('Remove this ' + label(mid) + '? It disappears from your page straight away.') : Promise.resolve(true)).then(function (ok) { if (ok) o.remove(mid); });
        return;
      }
      if (b.hasAttribute('data-move') && o.move) { o.move(b.getAttribute('data-move'), +b.getAttribute('data-dir')); return; }
      if (b.hasAttribute('data-sample') && o.useSample) { o.useSample(b.getAttribute('data-kind'), o.samples[+b.getAttribute('data-sample')]); }
    });
    root.addEventListener('keydown', function (e) {
      var tb = e.target.closest('[role="tab"]'); if (!tb) return;
      var all = $$('[role="tab"]', root), i = all.indexOf(tb);
      var j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
      if (j == null) return;
      e.preventDefault(); var n = all[(j + all.length) % all.length]; show(n.getAttribute('data-tab')); n.focus();
    });
    function names1() { var n = w.roasters.map(function (r) { return t(r.name); }).filter(Boolean); return n.length === 1 ? n[0] : ''; }
    function label(mid) {
      var m = media.filter(function (x) { return x.media_id === mid; })[0] || {};
      return { cover: 'cover photo', logo: 'logo', gallery: 'photo', menu_image: 'menu photo', menu_pdf: 'menu PDF' }[m.kind] || 'file';
    }

    function upload(kind, files) {
      if (!o.upload || !files.length) return;
      var slot = kind === 'menu' ? 'menu' : kind;
      mediaErr[slot] = '';
      busy[slot] = true; redrawMedia();
      var chain = Promise.resolve();
      files.forEach(function (file) {
        chain = chain.then(function () {
          var k = kind === 'menu' ? (file.type === 'application/pdf' ? 'menu_pdf' : 'menu_image') : kind;
          return prepare(file, k).then(function (pr) {
            if (!pr.ok) { mediaErr[slot] = (file.name ? file.name + ': ' : '') + PREP_MSG[pr.code]; return; }
            return o.upload(k, pr).then(function (r) { if (r && !r.ok) mediaErr[slot] = r.message || 'That didn’t upload. Try again.'; });
          });
        });
      });
      chain.then(function () { busy[slot] = false; redrawMedia(); });
    }
    function redrawMedia() {
      var a = document.activeElement, focusKind = a && a.getAttribute && a.getAttribute('data-upload');
      drawPhotos(); drawMenu();
      if (focusKind) { var n = $('[data-upload="' + focusKind + '"]', root); if (n) n.focus(); }
    }

    function show(tab) {
      if (!DRAW[tab]) return;
      current = tab;
      $$('[role="tab"]', root).forEach(function (x) { var on = x.getAttribute('data-tab') === tab; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; });
      $$('[data-panel]', root).forEach(function (p) { p.hidden = p.getAttribute('data-panel') !== tab; });
      if (o.onTab) o.onTab(tab);
    }

    paint();
    return {
      get: function () { return toFields(w); },
      errors: function () { return errs; },
      firstErrorTab: function () { var k = Object.keys(errs)[0]; return k ? TAB_OF(k) : null; },
      set: function (fields) { w = toWork(fields); Object.keys(DRAW).forEach(function (k) { if (k !== 'photos' && k !== 'menu') DRAW[k](); }); paint(); },
      setMedia: function (list) { media = (list || []).slice(); redrawMedia(); },
      setMediaError: function (kind, msg) { mediaErr[kind] = msg; redrawMedia(); },
      show: show,
      tab: function () { return current; },
      media: function () { return media.slice(); },
    };
  }

  window.CupdProfileForm = { create: create, prepare: prepare, toFields: toFields, toWork: toWork, check: function (f) { var w = toWork(f); return check(w, toFields(w)); }, LIMITS: L, TABS: TABS };
})();
