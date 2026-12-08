/* Shows the main site's "for businesses" links only when
   CUPD_SITE.features.businessLinks is true (config/site.js).
   On localhost, ?preview-business-links shows them for review.
   Fails closed: links stay hidden on any error. */
(function () {
  'use strict';
  try {
    var on = !!(window.CUPD_SITE && window.CUPD_SITE.features && window.CUPD_SITE.features.businessLinks === true);
    if (!on && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
      on = new URLSearchParams(location.search).has('preview-business-links');
    }
    if (!on) return;
    document.querySelectorAll('[data-business-link]').forEach(function (a) { a.hidden = false; });
  } catch (e) { /* stay hidden */ }
})();
