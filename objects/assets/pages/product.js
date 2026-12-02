/* Cupd. Objects — product detail page (/objects/product/?id=heavyweight-01). */
(function () {
  'use strict';
  var CO = window.CO, cfg = CO.cfg, esc = CO.esc;

  CO.mount('collection');
  var main = document.getElementById('main');
  var p = CO.products[CO.param('id')];
  var col = p && CO.collections[p.collection];

  if (!p || !col) {
    main.innerHTML = '<section class="wrap page-head"><h1 class="display">Not found.</h1>' +
      '<p>We couldn’t find that object. <a class="link" href="/objects/">Return to the collection</a>.</p></section>';
    return;
  }

  var st = CO.status(col);
  var sizes = CO.sizesFor(p);
  var guide = cfg.sizeGuides[CO.optionSource(p).sizeGuide];
  var colours = CO.colourwaysFor(p);
  var colour = colours ? CO.colourway(p, CO.param('colour')).id : null;
  CO.title(p.name + ' — ' + col.label + ' — Cupd. Objects');

  /* Gallery */
  function frames(images) {
    return images.map(function (im, i) {
      return '<div class="frame r45' + (i ? ' reveal' : '') + '">' + CO.img(im, { eager: i === 0 }) + '</div>';
    }).join('');
  }
  var images = CO.imagesFor(p, colour);
  var gallery = '<div class="gallery" aria-label="Images of ' + esc(p.name) + '">' +
    '<div class="gallery__track" tabindex="0">' + frames(images) + '</div>' +
    '<span class="gallery__count" aria-hidden="true"><span data-idx>1</span> / <span data-total>' + images.length + '</span></span>' +
  '</div>';

  /* Price */
  var list = CO.listPrice(p);
  var price = '<div class="pdp__price"><span>' + CO.money(p.price) + '</span>' +
    (list && list > p.price ? '<span class="strike">' + CO.money(list) + '</span><span class="muted">Save ' + CO.money(list - p.price) + '</span>' : '') +
    '</div>';

  /* State */
  function stateBlock() {
    if (st.state === 'open') {
      return '<div class="pdp__state"><span class="label">Pre-order</span>' +
        '<span class="muted">Window closes in <span class="count" data-countdown="' + st.closes.toISOString() + '">' + CO.countdown(st.closes - Date.now()) + '</span>. ' +
        'Dispatched ' + esc(col.dispatch) + '.</span></div>';
    }
    if (st.state === 'coming_soon') {
      return '<div class="pdp__state"><span class="label">Coming soon</span>' +
        '<span class="muted">' + (st.opens ? 'Pre-orders open ' + esc(CO.date(st.opens)) + ' at ' + esc(CO.time(st.opens)) + ', for seven days.' : 'Pre-orders open soon.') + '</span></div>';
    }
    return '<div class="pdp__state"><span class="label">Archived</span>' +
      '<span class="muted">Made to order for ' + esc(col.label) + '. This object will not be made again.</span></div>';
  }

  /* Colours */
  var colourBlock = '';
  if (colours) {
    colourBlock = '<fieldset class="colours" id="colours"><legend><span class="label">' + (p.optionsFrom ? 'T-shirt colour' : 'Colour') + '</span>' +
      '<span class="muted" data-colour-name>' + esc(CO.colourway(p, colour).description || CO.colourway(p, colour).name) + '</span></legend>' +
      '<div class="colours__opts">' + colours.map(function (c) {
        return '<label class="colour"><input type="radio" name="colour" value="' + esc(c.id) + '"' + (c.id === colour ? ' checked' : '') + '>' +
          '<span><span class="chip" data-swatch="' + esc(c.swatch) + '"></span>' + esc(c.name) + '</span></label>';
      }).join('') + '</div></fieldset>';
  }

  /* Sizes */
  var sizeBlock = '';
  if (sizes && st.state !== 'closed') {
    sizeBlock = '<fieldset class="sizes" id="sizes"><legend><span class="label">' + (p.optionsFrom ? 'T-shirt size' : 'Size') + '</span>' +
      (guide ? '<a class="link muted" href="#size-guide" data-guide>Size guide</a>' : '') + '</legend>' +
      '<div class="sizes__opts">' + sizes.map(function (s) {
        return '<label class="size"><input type="radio" name="size" value="' + esc(s) + '"><span>' + esc(s) + '</span></label>';
      }).join('') + '</div><p class="error" id="size-error" aria-live="polite"></p></fieldset>';
  }

  /* Buy */
  function buyBlock() {
    if (st.state === 'open') {
      return '<div class="pdp__buy"><button class="btn btn--block" type="button" data-add>Add to bag — ' + CO.money(p.price) + '</button>' +
        '<p class="pdp__buy-note">' + esc(cfg.preorder.buyNote || '') + '</p></div>';
    }
    if (st.state === 'coming_soon') {
      return '<div class="pdp__buy"><button class="btn btn--block" type="button" disabled>' + (st.opens ? 'Opens ' + esc(CO.date(st.opens)) : 'Coming soon') + '</button>' +
        '<button class="btn btn--ghost btn--block" type="button" data-open="signup">Get early access</button></div>';
    }
    return '<div class="pdp__buy"><button class="btn btn--block" type="button" disabled>Collection closed</button>' +
      '<button class="btn btn--ghost btn--block" type="button" data-open="signup">Early access to what’s next</button></div>';
  }

  /* Accordions */
  function ul(arr) { return '<ul>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function acc(title, body, open, id) {
    return '<details' + (open ? ' open' : '') + (id ? ' id="' + id + '"' : '') + '><summary>' + esc(title) + '</summary><div class="acc__body">' + body + '</div></details>';
  }
  var accs = [];
  accs.push(acc('Description', p.description.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + (p.details && p.details.length ? ul(p.details) : ''), true));
  if (p.includes) {
    accs.push(acc('What’s included', '<div class="includes">' + p.includes.map(function (id) {
      var x = CO.products[id];
      return '<a href="/objects/product/?id=' + encodeURIComponent(x.id) + '"><span class="frame r45">' + CO.img(x.images[0], { decorative: true }) + '</span>' +
        '<span><span class="it">' + esc(x.name) + '</span><br><span class="muted">' + esc(x.kind) + ' · ' + esc(x.colour) + '</span></span><span class="muted">' + CO.money(x.price) + '</span></a>';
    }).join('') + '</div>'));
    var mats = [], care = [];
    p.includes.forEach(function (id) {
      var x = CO.products[id];
      mats.push('<p><span class="it">' + esc(x.name) + '</span></p>' + ul(x.materials));
      care.push('<p><span class="it">' + esc(x.name) + '</span></p>' + ul(x.care));
    });
    accs.push(acc('Materials', mats.join('')));
    accs.push(acc('Care', care.join('')));
  } else {
    if (p.materials && p.materials.length) accs.push(acc('Materials', ul(p.materials)));
    if (p.care && p.care.length) accs.push(acc('Care', ul(p.care)));
  }
  if (guide) {
    var fit = CO.optionSource(p).fitNote;
    accs.push(acc('Size & fit', (fit ? '<p>' + esc(fit) + '</p>' : '') +
      '<table class="table"><thead><tr>' + guide.columns.map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      guide.rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return i ? '<td>' + esc(c) + '</td>' : '<th scope="row">' + esc(c) + '</th>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table><p class="fineprint">' + esc(guide.note) + '</p>', false, 'size-guide'));
  }
  accs.push(acc('Pre-order information',
    cfg.preorder.steps.map(function (s) { return '<p><span class="it">' + esc(s.title) + '</span> ' + esc(CO.fill(s.text, col, st)) + '</p>'; }).join('') +
    ul(cfg.preorder.notes)));

  /* More from the collection */
  var others = col.products.filter(function (id) { return id !== p.id; }).map(function (id) { return CO.products[id]; }).filter(Boolean).slice(0, 3);
  var more = '<section class="wrap more" aria-labelledby="more-title"><div class="section-head"><h2 class="label" id="more-title">Complete the order</h2>' +
    '<a class="label link" href="/objects/">' + esc(col.label) + '</a></div><div class="grid">' +
    others.map(function (x) {
      return '<a class="card reveal" href="/objects/product/?id=' + encodeURIComponent(x.id) + '"><div class="frame r45">' + CO.img(x.images[0]) +
        (x.images[1] ? CO.img(x.images[1], { decorative: true }) : '') + '</div>' +
        '<div class="card__meta"><span class="card__name">' + esc(x.name) + '</span>' +
        (st.state === 'closed' ? '<span class="card__price muted">Archived</span>' : '<span class="card__price">' + CO.money(x.price) + '</span>') +
        '<span class="card__kind">' + esc(x.kind) + '</span></div></a>';
    }).join('') + '</div></section>';

  main.innerHTML = '' +
    '<div class="wrap"><nav class="crumbs" aria-label="Breadcrumb"><a href="/objects/">' + esc(col.label) + '</a><span aria-hidden="true">/</span>' +
      '<span aria-current="page">' + esc(p.name) + '</span></nav>' +
    '<div class="pdp">' + gallery +
      '<div class="pdp__info">' +
        '<div class="pdp__title"><p class="label muted">' + esc(col.label) + ' · ' + esc(p.kind) + '</p><h1>' + esc(p.name) + '</h1>' + price + '</div>' +
        '<p class="pdp__summary">' + esc(p.summary) + ' <span class="it">' + esc(p.colour) + '.</span></p>' +
        stateBlock() + colourBlock + sizeBlock + buyBlock() +
        '<div class="acc">' + accs.join('') + '</div>' +
      '</div></div></div>' + more;

  CO.enhance(main);

  /* Colour swatches (set from script: the page's CSP blocks inline styles) */
  main.querySelectorAll('[data-swatch]').forEach(function (el) { el.style.backgroundColor = el.getAttribute('data-swatch'); });

  /* Colour selection swaps the gallery (product pages with their own colourways) */
  var colourSet = main.querySelector('#colours');
  if (colourSet) colourSet.addEventListener('change', function (e) {
    colour = e.target.value;
    var cw = CO.colourway(p, colour);
    main.querySelector('[data-colour-name]').textContent = cw.description || cw.name;
    var u = new URL(location.href); u.searchParams.set('colour', colour); history.replaceState(null, '', u);
    if (p.colourways) {
      var imgs = CO.imagesFor(p, colour);
      track.innerHTML = frames(imgs);
      track.scrollLeft = 0;
      idx.textContent = '1';
      main.querySelector('[data-total]').textContent = imgs.length;
      CO.enhance(track);
    }
  });

  /* Mobile gallery counter */
  var track = main.querySelector('.gallery__track'), idx = main.querySelector('[data-idx]');
  track.addEventListener('scroll', function () {
    idx.textContent = Math.round(track.scrollLeft / track.clientWidth) + 1;
  }, { passive: true });

  /* Size guide link opens and scrolls to the accordion */
  main.addEventListener('click', function (e) {
    if (e.target.closest('[data-guide]')) {
      e.preventDefault();
      var d = document.getElementById('size-guide');
      d.open = true;
      d.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  /* Add to bag */
  var add = main.querySelector('[data-add]');
  if (add) {
    var fs = main.querySelector('#sizes'), err = main.querySelector('#size-error');
    if (fs) fs.addEventListener('change', function () { fs.classList.remove('is-error'); err.textContent = ''; });
    add.addEventListener('click', function () {
      var size = null;
      if (fs) {
        var checked = fs.querySelector('input:checked');
        if (!checked) {
          fs.classList.add('is-error');
          err.textContent = 'Please select a size.';
          fs.querySelector('input').focus();
          return;
        }
        size = checked.value;
      }
      CO.openBag(CO.bag.add(p.id, size, 1, colour));
    });
  }
})();
