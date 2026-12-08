/* Registers the service worker (shell cache only) and offers "install"
   where the browser supports it. Skipped under automated tests. */
(function () {
  'use strict';
  if (!('serviceWorker' in navigator) || !window.isSecureContext || navigator.webdriver) return;
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('/business/sw.js', { scope: '/business/' }).catch(function () {});
  });
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    document.documentElement.classList.add('can-install');
  });
  window.CupdBizInstall = {
    available: function () { return !!deferred; },
    standalone: function () { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; },
    ios: function () { return /iPhone|iPad|iPod/.test(navigator.userAgent); },
    prompt: function () { if (!deferred) return Promise.resolve(false); deferred.prompt(); return deferred.userChoice.then(function (c) { deferred = null; return c.outcome === 'accepted'; }); },
  };
})();
