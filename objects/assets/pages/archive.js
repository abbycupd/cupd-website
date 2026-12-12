/* Cupd. Objects: every collection (/objects/archive/). Uses the site's
   shared row list, like the journal. */
(function () {
  'use strict';
  var CO = window.CO, cfg = CO.cfg, esc = CO.esc;

  CO.mount('archive');
  CO.title('Archive · Cupd. Objects');
  var main = document.getElementById('main');

  var STATE = { coming_soon: 'Coming soon', open: 'Pre-orders open', closed: 'Closed' };

  function row(col) {
    if (col.placeholder) {
      return '<li><div class="ob-row-quiet"><span class="row-title">' + esc(col.label) + '</span>' +
        '<span class="row-meta">' + esc(col.note || col.title) + '</span></div></li>';
    }
    var st = CO.status(col);
    var dates = st.opens && st.closes ? CO.shortDate(st.opens).replace(/ \d{4}$/, '') + ' to ' + CO.shortDate(st.closes) : 'Dates to come';
    return '<li><a href="/objects/' + (col.id === cfg.currentCollection ? '' : '?c=' + encodeURIComponent(col.id)) + '">' +
      '<span class="row-title">' + esc(col.label) + ' · ' + esc(col.title) + '</span>' +
      '<span class="row-meta">' + esc(STATE[st.state]) + ' · ' + esc(dates) + '</span>' +
      '<span class="row-arrow" aria-hidden="true">→</span></a></li>';
  }

  main.innerHTML = '<div class="wrap ob-page">' +
    '<p class="kicker">Objects</p><h1 class="ob-title">Archive.</h1>' +
    '<p class="ob-lead">Each collection is made once, in a single seven-day window. This is the record.</p>' +
    '<ul class="row-list ob-archive">' + cfg.collections.slice().reverse().map(row).join('') + '</ul></div>';
})();
