/* Cupd. shared page script: the mobile menu, store links and sample Treats
   cards. Pages work without it. */
(function () {
  'use strict';

  /* Store links. Android isn't on Google Play yet (checked 23 Dec 2026), so
     every [data-android] element reads "coming soon" and links nowhere.
     When the listing is public, put its URL here: each one becomes a link. */
  var ANDROID_URL = '';
  if (ANDROID_URL) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-android]'), function (el) {
      var a = document.createElement('a');
      a.href = ANDROID_URL;
      a.className = el.className.replace(/\bis-soon\b/, '').trim();
      a.innerHTML = 'Get it on Google Play <span class="arrow" aria-hidden="true">↗</span>';
      el.parentNode.replaceChild(a, el);
    });
  }

  /* Sample Treats cards ([data-treats-card='{"cafeName":…}']), drawn by the
     dashboard's renderer to the app's card spec, so every preview matches
     the customer's card. The static markup inside stays if the renderer
     isn't on the page. */
  if (window.CupdTreatsCard && window.CupdCardIcons) {
    Array.prototype.forEach.call(document.querySelectorAll('[data-treats-card]'), function (el) {
      try {
        var o = JSON.parse(el.getAttribute('data-treats-card'));
        o.width = Math.min(o.width || 320, el.clientWidth || 320);
        el.textContent = '';
        el.appendChild(window.CupdTreatsCard.render(o));
        el.classList.add('is-drawn');
      } catch (e) { /* keep the fallback */ }
    });
  }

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
  var wide = window.matchMedia('(min-width: 861px)');
  (wide.addEventListener ? wide.addEventListener.bind(wide, 'change') : wide.addListener.bind(wide))(function (m) { if (m.matches) close(false); });
})();
