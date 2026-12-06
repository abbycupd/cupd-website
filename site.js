/* Cupd. shared page script: the mobile menu. Pages work without it. */
(function () {
  'use strict';
  var menu = document.querySelector('.menu');
  if (!menu) return;
  var summary = menu.querySelector('summary');
  function close(focus) {
    if (!menu.open) return;
    menu.open = false;
    if (focus) summary.focus();
  }
  menu.addEventListener('click', function (e) { if (e.target.closest('.menu-panel a')) close(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(true); });
  document.addEventListener('click', function (e) { if (!menu.contains(e.target)) close(false); });
  // The menu is for small screens only: close it if the window grows past it.
  var wide = window.matchMedia('(min-width: 721px)');
  (wide.addEventListener ? wide.addEventListener.bind(wide, 'change') : wide.addListener.bind(wide))(function (m) { if (m.matches) close(false); });
})();
