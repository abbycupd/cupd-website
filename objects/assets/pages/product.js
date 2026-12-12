/* Cupd. Objects: a product page (/objects/product/?id=label-tee-01). */
(function () {
  'use strict';
  var CO = window.CO, cfg = CO.cfg, esc = CO.esc;

  CO.mount('product');
  var main = document.getElementById('main');
  var p = CO.products[CO.param('id')];
  var col = p && CO.collections[p.collection];

  if (!p || !col) {
    main.innerHTML = '<div class="wrap ob-page"><p class="kicker">Objects</p><h1 class="ob-title">Not found.</h1>' +
      '<p class="ob-lead">We couldn’t find that one.</p>' +
      '<a class="text-link" href="/objects/"><span>Back to the collection</span> <span aria-hidden="true">→</span></a></div>';
    return;
  }

  var st = CO.status(col);
  var sizes = CO.sizesFor(p);
  var guide = cfg.sizeGuides[CO.optionSource(p).sizeGuide];
  var colours = CO.colourwaysFor(p);
  var colour = colours ? CO.colourway(p, CO.param('colour')).id : null;
  CO.title(p.name + ' · ' + col.title + ' · Cupd. Objects');

  /* Gallery: stacked on wide screens, swiped on small ones */
  function frames(images) {
    return images.map(function (im, i) { return '<div class="ob-ph">' + CO.img(im, { eager: i === 0 }) + '</div>'; }).join('');
  }
  var images = CO.imagesFor(p, colour);
  var gallery = '<div class="ob-gallery" role="group" aria-label="Photographs of ' + esc(p.name) + '">' +
    '<div class="ob-gallery-track" tabindex="0">' + frames(images) + '</div>' +
    '<span class="ob-gallery-count" aria-hidden="true"><span data-idx>1</span> / <span data-total>' + images.length + '</span></span>' +
  '</div>';

  /* Price */
  var list = CO.listPrice(p);
  var price = '<p class="ob-price">' + (st.state === 'closed' ? '<span class="ob-muted">Archived</span>' : CO.money(p.price) +
    (list && list > p.price ? ' <span class="ob-muted">rather than ' + CO.money(list) + '</span>' : '')) + '</p>';

  /* Colour */
  var colourBlock = '';
  if (colours) {
    var cw0 = CO.colourway(p, colour);
    colourBlock = '<fieldset class="ob-opts" id="colours"><legend><span>' + (p.optionsFrom ? 'T-shirt colour' : 'Colour') + '</span>' +
      '<span class="ob-muted" data-colour-name>' + esc(cw0.description || cw0.name) + '</span></legend>' +
      '<div class="ob-choices">' + colours.map(function (c) {
        return '<label class="ob-choice"><input type="radio" name="colour" value="' + esc(c.id) + '"' + (c.id === colour ? ' checked' : '') + '>' +
          '<span><span class="ob-chip" data-swatch="' + esc(c.swatch) + '"></span>' + esc(c.name) + '</span></label>';
      }).join('') + '</div></fieldset>';
  }

  /* Size */
  var sizeBlock = '';
  if (sizes && st.state !== 'closed') {
    sizeBlock = '<fieldset class="ob-opts" id="sizes"><legend><span>' + (p.optionsFrom ? 'T-shirt size' : 'Size') + '</span>' +
      (guide ? '<a class="ob-link" href="#size-guide" data-guide>Size guide</a>' : '') + '</legend>' +
      '<div class="ob-choices ob-sizes">' + sizes.map(function (s) {
        return '<label class="ob-choice"><input type="radio" name="size" value="' + esc(s) + '"><span>' + esc(s) + '</span></label>';
      }).join('') + '</div><p class="ob-error" id="size-error" aria-live="polite"></p></fieldset>';
  }

  /* Buy */
  function buyBlock() {
    if (st.state === 'open') {
      return '<div class="ob-buy"><button class="btn ob-block" type="button" data-add>Add to bag</button>' +
        '<p class="ob-fine">' + esc(cfg.preorder.buyNote || '') + ' ' + CO.stateLine(col, st) + '</p></div>';
    }
    if (st.state === 'coming_soon') {
      return '<div class="ob-buy"><button class="btn ob-block" type="button" disabled>' + (st.opens ? 'Opens ' + esc(CO.date(st.opens)) : 'Not open yet') + '</button>' +
        '<p class="ob-fine">' + CO.stateLine(col, st) + ' <a href="/objects/#early-access">Hear when it opens</a>.</p></div>';
    }
    return '<div class="ob-buy"><p class="ob-fine">Made to order for ' + esc(col.label) + ' and not made again. ' +
      '<a href="/objects/#early-access">Hear about the next one</a>.</p></div>';
  }

  /* Details */
  function ul(arr) { return '<ul>' + arr.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'; }
  function acc(title, body, id) {
    return '<details' + (id ? ' id="' + id + '"' : '') + '><summary>' + esc(title) + '</summary><div class="ob-acc-body">' + body + '</div></details>';
  }
  var accs = [];
  if (p.includes) {
    accs.push(acc('What’s in it', '<ul class="ob-includes">' + p.includes.map(function (id) {
      var x = CO.products[id];
      return '<li><a href="/objects/product/?id=' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a> <span class="ob-muted">' + esc(x.kind) + ', ' + CO.money(x.price) + '</span></li>';
    }).join('') + '</ul>'));
    var mats = [], care = [];
    p.includes.forEach(function (id) {
      var x = CO.products[id];
      mats.push('<p>' + esc(x.name) + '</p>' + ul(x.materials));
      care.push('<p>' + esc(x.name) + '</p>' + ul(x.care));
    });
    accs.push(acc('Materials', mats.join('')));
    accs.push(acc('Care', care.join('')));
  } else {
    if (p.details && p.details.length) accs.push(acc('Details', ul(p.details)));
    if (p.materials && p.materials.length) accs.push(acc('Materials', ul(p.materials)));
    if (p.care && p.care.length) accs.push(acc('Care', ul(p.care)));
  }
  if (guide) {
    var fit = CO.optionSource(p).fitNote;
    accs.push(acc('Size and fit', (fit ? '<p>' + esc(fit) + '</p>' : '') +
      '<table class="ob-table"><thead><tr>' + guide.columns.map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      guide.rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return i ? '<td>' + esc(c) + '</td>' : '<th scope="row">' + esc(c) + '</th>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table><p class="ob-fine">' + esc(guide.note) + '</p>', 'size-guide'));
  }
  accs.push(acc('Made to order',
    cfg.preorder.steps.map(function (s) { return '<p>' + esc(s.title) + ' ' + esc(CO.fill(s.text, col, st)) + '</p>'; }).join('') +
    ul(cfg.preorder.notes)));

  /* The rest of the collection */
  var others = col.products.filter(function (id) { return id !== p.id; }).map(function (id) { return CO.products[id]; }).filter(Boolean);
  var more = '<section class="ob-more" aria-labelledby="more-title"><div class="ob-more-head"><h2 class="ob-more-title" id="more-title">Also in ' + esc(col.title) + '</h2>' +
    '<a class="text-link" href="/objects/"><span>The collection</span> <span aria-hidden="true">→</span></a></div><ul class="ob-grid ob-grid-small">' +
    others.map(function (x) {
      return '<li><a class="ob-item" href="/objects/product/?id=' + encodeURIComponent(x.id) + '"><span class="ob-ph">' + CO.img(x.images[0]) + '</span>' +
        '<span class="ob-item-name">' + esc(x.name) + '</span>' +
        (st.state === 'closed' ? '<span class="ob-item-price ob-muted">Archived</span>' : '<span class="ob-item-price">' + CO.money(x.price) + '</span>') +
        '<span class="ob-item-sub">' + esc(x.kind) + '</span></a></li>';
    }).join('') + '</ul></section>';

  main.innerHTML = '<div class="wrap">' +
    '<nav class="ob-crumbs" aria-label="Breadcrumb"><a href="/objects/">' + esc(col.title) + '</a> <span aria-hidden="true">/</span> <span aria-current="page">' + esc(p.name) + '</span></nav>' +
    '<div class="ob-pdp">' + gallery +
      '<div class="ob-info">' +
        '<p class="kicker">' + esc(col.label) + ' · ' + esc(p.kind) + '</p>' +
        '<h1 class="ob-name">' + esc(p.name) + '</h1>' + price +
        '<div class="ob-desc">' + p.description.map(function (t) { return '<p>' + esc(t) + '</p>'; }).join('') + '</div>' +
        colourBlock + sizeBlock + buyBlock() +
        '<div class="ob-acc">' + accs.join('') + '</div>' +
      '</div></div>' + more + '</div>';

  /* Colour chips (set from script: the page's CSP blocks inline styles) */
  main.querySelectorAll('[data-swatch]').forEach(function (el) { el.style.backgroundColor = el.getAttribute('data-swatch'); });

  var track = main.querySelector('.ob-gallery-track'), idx = main.querySelector('[data-idx]');

  /* Choosing a colour swaps the photographs (products with their own colourways) */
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
    }
  });

  /* Counter for the swiped gallery */
  track.addEventListener('scroll', function () {
    idx.textContent = Math.round(track.scrollLeft / track.clientWidth) + 1;
  }, { passive: true });

  /* "Size guide" opens the size and fit details */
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
          err.textContent = 'Choose a size.';
          fs.querySelector('input').focus();
          return;
        }
        size = checked.value;
      }
      CO.openBag(CO.bag.add(p.id, size, 1, colour));
    });
  }
})();
