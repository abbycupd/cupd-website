/* Cupd. Objects — collection archive (/objects/archive/). */
(function () {
  'use strict';
  var CO = window.CO, cfg = CO.cfg, esc = CO.esc;

  CO.mount('archive');
  CO.title('Archive — Cupd. Objects');
  var main = document.getElementById('main');

  var STATE_LABEL = { coming_soon: 'Coming soon', open: 'Pre-orders open', closed: 'Archived' };

  function row(col) {
    if (col.placeholder) {
      return '<div class="arow arow--placeholder reveal"><div class="frame r45" aria-hidden="true"></div>' +
        '<span class="label">' + esc(col.label) + '</span>' +
        '<span class="arow__title">' + esc(col.title) + '</span>' +
        '<span>' + esc(col.note || '') + '</span>' +
        '<span class="label arow__state">Forthcoming</span></div>';
    }
    var st = CO.status(col);
    var dates = st.opens && st.closes
      ? CO.shortDate(st.opens).replace(/ \d{4}$/, '') + ' – ' + CO.shortDate(st.closes)
      : 'Dates to be announced';
    var items = (col.products || []).map(function (id) { return CO.products[id]; }).filter(Boolean);
    var single = items.filter(function (x) { return !x.includes; }).length;
    var count = single + ' objects' + (items.length > single ? ' and a set' : '');
    return '<a class="arow reveal" href="/objects/' + (col.id === cfg.currentCollection ? '' : '?c=' + encodeURIComponent(col.id)) + '">' +
      '<div class="frame r45">' + CO.img(col.hero, { decorative: true }) + '</div>' +
      '<span class="label">' + esc(col.label) + '</span>' +
      '<span class="arow__title">' + esc(col.title) + '</span>' +
      '<span class="muted">' + esc(dates) + '<br>' + esc(count) + '</span>' +
      '<span class="label arow__state">' + esc(STATE_LABEL[st.state]) + '</span></a>';
  }

  main.innerHTML = '<div class="wrap">' +
    '<section class="page-head"><h1 class="display">Archive.</h1>' +
      '<p>Every collection is made once, in a single seven-day window. This is the record of each one: what we made, and when.</p></section>' +
    '<div class="archive" role="list">' + cfg.collections.slice().reverse().map(function (c) {
      return '<div role="listitem">' + row(c) + '</div>';
    }).join('') + '</div></div>';

  CO.enhance(main);
})();
