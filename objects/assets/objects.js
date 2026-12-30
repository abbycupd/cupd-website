/* Cupd. Objects product pages: colour switch and gallery.
   Without JavaScript every photo stays visible as a thumbnail link, so
   nothing is hidden from anyone. No network requests, no storage. */
(function () {
  'use strict';
  var main = document.getElementById('ob-main');
  if (!main) return;
  var label = document.getElementById('ob-colour-name');
  var colours = Array.prototype.slice.call(document.querySelectorAll('.ob-colour'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('.ob-thumbs[data-colour]'));
  var thumbs = Array.prototype.slice.call(document.querySelectorAll('.ob-thumb'));

  function show(t) {
    main.src = t.getAttribute('data-src');
    main.srcset = t.getAttribute('data-srcset') || '';
    main.alt = t.getAttribute('data-alt');
    thumbs.forEach(function (x) { x.setAttribute('aria-current', x === t ? 'true' : 'false'); });
  }
  function pick(id, keepImage) {
    colours.forEach(function (c) { c.setAttribute('aria-pressed', c.getAttribute('data-colour') === id ? 'true' : 'false'); });
    groups.forEach(function (g) { g.hidden = g.getAttribute('data-colour') !== id; });
    var c = colours.filter(function (x) { return x.getAttribute('data-colour') === id; })[0];
    if (c && label) label.textContent = c.getAttribute('data-name');
    if (!keepImage) {
      var first = document.querySelector('.ob-thumbs[data-colour="' + id + '"] .ob-thumb');
      if (first) show(first);
    }
  }

  thumbs.forEach(function (t) {
    t.addEventListener('click', function (e) { e.preventDefault(); show(t); });
  });
  colours.forEach(function (c) {
    c.addEventListener('click', function () { pick(c.getAttribute('data-colour')); });
  });

  // A shared link can name a colour: /objects/the-everyday-tee/#midnight
  var want = (location.hash || '').slice(1);
  var start = colours.filter(function (c) { return c.getAttribute('data-colour') === want; })[0] || colours[0];
  if (start) pick(start.getAttribute('data-colour'), start === colours[0]);
  else if (thumbs[0]) show(thumbs[0]);
})();
