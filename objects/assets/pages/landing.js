/* Cupd. Objects — collection landing page (/objects/, or /objects/?c=001). */
(function () {
  'use strict';
  var CO = window.CO, cfg = CO.cfg, esc = CO.esc;

  var col = CO.collections[CO.param('c') || cfg.currentCollection];
  CO.mount('collection');
  var main = document.getElementById('main');

  if (!col || col.placeholder) {
    main.innerHTML = '<section class="wrap page-head"><h1 class="display">Not yet.</h1>' +
      '<p>This collection is still in development. <a class="link" href="/objects/">Return to the current collection</a>.</p></section>';
    return;
  }

  var st = CO.status(col);
  CO.title(col.label + ', ' + col.title + ' — Cupd. Objects');

  var products = col.products.map(function (id) { return CO.products[id]; }).filter(Boolean);
  var featured = CO.products[col.featured];
  var grid = products.filter(function (p) { return p !== featured; });

  function stateBlock() {
    if (st.state === 'open') {
      return '<div class="state-line"><span class="label">Pre-orders open</span>' +
        '<span class="muted">Closes in <span class="count" data-countdown="' + st.closes.toISOString() + '">' + CO.countdown(st.closes - Date.now()) + '</span></span></div>' +
        '<div class="hero__actions"><a class="btn" href="#objects">Shop the collection</a></div>';
    }
    if (st.state === 'coming_soon') {
      return '<div class="state-line"><span class="label">Coming soon</span>' +
        (st.opens ? '<span class="muted">Pre-orders open ' + esc(CO.date(st.opens)) + ' at ' + esc(CO.time(st.opens)) + '</span>' : '') + '</div>' +
        '<div class="hero__actions"><button class="btn" type="button" data-open="signup">Get early access</button>' +
        '<a class="btn btn--ghost" href="#objects">Preview the collection</a></div>';
    }
    return '<div class="state-line"><span class="label">Closed and archived</span>' +
      (st.closes ? '<span class="muted">Pre-orders closed ' + esc(CO.shortDate(st.closes)) + '</span>' : '') + '</div>' +
      '<div class="hero__actions"><a class="btn btn--ghost" href="#objects">View the collection</a>' +
      '<button class="btn" type="button" data-open="signup">Early access to what’s next</button></div>';
  }

  function priceLabel(p) {
    if (st.state === 'closed') return '<span class="card__price muted">Archived</span>';
    return '<span class="card__price">' + CO.money(p.price) + '</span>';
  }

  function card(p) {
    // Hover shows the second colourway if there is one, otherwise the second image.
    var alt = p.colourways && p.colourways[1] ? p.colourways[1].images[0] : p.images[1];
    var second = alt ? CO.img(alt, { decorative: true }) : '';
    return '<a class="card reveal" href="/objects/product/?id=' + encodeURIComponent(p.id) + '">' +
      '<div class="frame r45">' + CO.img(p.images[0]) + second + '</div>' +
      '<div class="card__meta"><span class="card__name">' + esc(p.name) + '</span>' + priceLabel(p) +
      '<span class="card__kind">' + esc(p.kind) + ' · ' + (p.colourways
        ? p.colourways.map(function (c) { return esc(c.name); }).join(', ')
        : esc(p.colour)) + '</span></div></a>';
  }

  function feature(p) {
    if (!p) return '';
    var list = CO.listPrice(p);
    var items = (p.includes || []).map(function (id) {
      var x = CO.products[id];
      return '<li><span class="it">' + esc(x.name) + '</span><span class="muted">' + esc(x.kind) + '</span></li>';
    }).join('');
    var price = st.state === 'closed' ? '<span class="muted">Archived</span>'
      : '<span>' + CO.money(p.price) + '</span>' + (list > p.price ? '<span class="strike">' + CO.money(list) + '</span>' : '');
    return '<div class="feature">' +
      '<a class="frame r45 reveal" href="/objects/product/?id=' + encodeURIComponent(p.id) + '">' + CO.img(p.images[0]) + '</a>' +
      '<div class="feature__text reveal"><p class="label muted">' + esc(p.kind) + '</p>' +
        '<h3 class="h2">' + esc(p.name) + '</h3>' +
        '<p class="muted">' + esc(p.summary) + '</p>' +
        (items ? '<ul class="feature__list">' + items + '</ul>' : '') +
        '<div class="feature__price">' + price + '</div>' +
        '<div><a class="btn btn--ghost" href="/objects/product/?id=' + encodeURIComponent(p.id) + '">View ' + esc(p.name.replace(/\.$/, '')) + '</a></div>' +
      '</div></div>';
  }

  function editorial() {
    if (!col.editorial || !col.editorial.length) return '';
    var figs = col.editorial.slice(0, 2).map(function (im) {
      return '<figure class="reveal"><div class="frame r45">' + CO.img(im) + '</div>' +
        (im.caption ? '<figcaption>' + esc(im.caption) + '</figcaption>' : '') + '</figure>';
    }).join('');
    var quote = col.essay && col.essay[1] ? '<p class="lede editorial__quote reveal">' + esc(col.essay[1]) + '</p>' : '';
    return '<section class="wrap editorial" aria-label="Editorial">' + figs + quote + '</section>';
  }

  function release() {
    var pre = cfg.preorder;
    var steps = pre.steps.map(function (s, i) {
      return '<div class="step reveal"><span class="label muted">0' + (i + 1) + '</span>' +
        '<h3 class="h3">' + esc(s.title) + '</h3><p>' + esc(CO.fill(s.text, col, st)) + '</p></div>';
    }).join('');
    var notes = pre.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');
    return '<section class="wrap release" id="release" aria-labelledby="release-title">' +
      '<div class="release__head"><div><p class="label muted">Pre-order information</p>' +
        '<h2 class="h2" id="release-title">' + esc(pre.heading) + '</h2></div><p>' + esc(pre.lede) + '</p></div>' +
      '<div class="steps">' + steps + '</div>' +
      '<ul class="release__notes">' + notes + '</ul></section>';
  }

  function signup() {
    var ea = cfg.earlyAccess;
    return '<section class="signup" id="early-access" aria-labelledby="ea-title"><div class="wrap signup__in">' +
      '<div><p class="label muted">Early access</p><h2 class="h2" id="ea-title">' + esc(ea.heading) + '</h2>' +
        '<p class="muted">' + esc(ea.text) + '</p></div>' +
      CO.signupForm('inline') + '</div></section>';
  }

  main.innerHTML = '' +
    '<section class="hero" aria-labelledby="hero-title">' +
      '<div class="frame hero__image">' + CO.img(col.hero, { eager: true }) + '</div>' +
      '<div class="wrap"><div class="hero__text">' +
        '<div><p class="label hero__kicker">' + esc(col.label) + '</p>' +
          '<h1 class="display" id="hero-title">' + esc(col.title) + '</h1></div>' +
        '<div class="hero__side"><p class="muted">' + esc(col.tagline) + '</p>' + stateBlock() + '</div>' +
      '</div></div>' +
    '</section>' +
    '<section class="wrap intro">' +
      '<p class="label muted reveal">' + esc(col.label) + '</p>' +
      '<div class="intro__body reveal"><p class="lede">' + esc(col.intro) + '</p>' +
        (col.essay && col.essay[0] ? '<p>' + esc(col.essay[0]) + '</p>' : '') + '</div>' +
    '</section>' +
    '<section class="wrap" id="objects" aria-labelledby="objects-title">' +
      '<div class="section-head"><h2 class="label" id="objects-title">The objects</h2>' +
        '<span class="label muted">' + grid.length + ' objects' + (featured ? ' and a set' : '') + '</span></div>' +
      '<div class="grid">' + grid.map(card).join('') + '</div>' +
      feature(featured) +
    '</section>' +
    editorial() +
    release() +
    signup();

  CO.enhance(main);
})();
