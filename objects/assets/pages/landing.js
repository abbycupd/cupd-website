/* Cupd. Objects: the collection page (/objects/, or /objects/?c=001). */
(function () {
  'use strict';
  var CO = window.CO, cfg = CO.cfg, esc = CO.esc;

  var col = CO.collections[CO.param('c') || cfg.currentCollection];
  CO.mount('collection');
  var main = document.getElementById('main');

  if (!col || col.placeholder) {
    main.innerHTML = '<div class="wrap ob-page"><p class="kicker">Objects</p><h1 class="ob-title">Not yet.</h1>' +
      '<p class="ob-lead">This collection is still in development.</p>' +
      '<a class="text-link" href="/objects/"><span>See the current collection</span> <span aria-hidden="true">→</span></a></div>';
    return;
  }

  var st = CO.status(col);
  CO.title(col.title + ' · Cupd. Objects');
  var products = col.products.map(function (id) { return CO.products[id]; }).filter(Boolean);

  function nextStep() {
    if (st.state === 'open') return '<a class="text-link" href="#objects"><span>Shop the collection</span> <span aria-hidden="true">↓</span></a>';
    return '<a class="text-link" href="#early-access"><span>' + (st.state === 'closed' ? 'Hear about the next one' : 'Hear when it opens') + '</span> <span aria-hidden="true">↓</span></a>';
  }

  function sub(p) {
    var bits = [p.kind];
    if (p.colourways) bits.push(p.colourways.map(function (c) { return c.name; }).join(' or '));
    return bits.join(' · ');
  }

  function item(p) {
    // Hovering shows the other colourway, or the second photograph.
    var alt = p.colourways && p.colourways[1] ? p.colourways[1].images[0] : p.images[1];
    var price = st.state === 'closed' ? '<span class="ob-item-price ob-muted">Archived</span>' : '<span class="ob-item-price">' + CO.money(p.price) + '</span>';
    return '<li><a class="ob-item" href="/objects/product/?id=' + encodeURIComponent(p.id) + '">' +
      '<span class="ob-ph">' + CO.img(p.images[0]) + (alt ? CO.img(alt, { decorative: true }) : '') + '</span>' +
      '<span class="ob-item-name">' + esc(p.name) + '</span>' + price +
      '<span class="ob-item-sub">' + esc(sub(p)) + '</span></a></li>';
  }

  function made() {
    var pre = cfg.preorder;
    return '<section class="ob-made" id="release" aria-labelledby="made-title">' +
      '<div><p class="kicker">How it works</p><h2 class="h2" id="made-title">' + esc(pre.heading) + '</h2>' +
        '<p class="ob-lead">' + esc(pre.lede) + '</p></div>' +
      '<div><ol class="ob-steps">' + pre.steps.map(function (s, i) {
        return '<li><span class="step-n">0' + (i + 1) + '</span><div><h3>' + esc(s.title) + '</h3><p>' + esc(CO.fill(s.text, col, st)) + '</p></div></li>';
      }).join('') + '</ol>' +
      '<ul class="ob-notes">' + pre.notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul></div>' +
    '</section>';
  }

  function signup() {
    var ea = cfg.earlyAccess;
    return '<section class="ob-ea" id="early-access" aria-labelledby="ea-title">' +
      '<div><p class="kicker">Early access</p><h2 class="h2" id="ea-title">' + esc(ea.heading) + '</h2>' +
        '<p class="ob-lead">' + esc(ea.text) + '</p></div>' +
      CO.signupForm('inline') + '</section>';
  }

  main.innerHTML = '<div class="wrap">' +
    '<section class="ob-head" aria-labelledby="col-title">' +
      '<p class="kicker">' + esc(col.label) + '</p>' +
      '<h1 class="ob-title" id="col-title">' + esc(col.title) + '</h1>' +
      '<div class="ob-head-side"><p class="ob-lead">' + esc(col.intro) + '</p>' +
        '<p class="ob-state">' + CO.stateLine(col, st) + '</p>' + nextStep() + '</div>' +
    '</section>' +
    '<section class="ob-collection" id="objects" aria-label="The objects">' +
      '<ul class="ob-grid">' + products.map(item).join('') + '</ul>' +
    '</section>' +
    made() +
    signup() +
  '</div>';
})();
