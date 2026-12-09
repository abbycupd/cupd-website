/* Runs first, before any other script or request on /cafes/invite/
   (contract §5): moves the invitation token from the address bar into
   this tab's sessionStorage and removes it from the URL and history.
   A second link opened in the same tab only changes the hash, so that is
   handled too, with a reload to show the new invitation. */
(function () {
  'use strict';
  function take() {
    var m = /^#t=([A-Za-z0-9_-]{16,200})$/.exec(location.hash);
    if (location.hash) history.replaceState(null, '', location.pathname);
    if (m) { try { sessionStorage.setItem('cupd.invite_token', m[1]); } catch (e) {} }
    return !!m;
  }
  take();
  window.addEventListener('hashchange', function () { if (take()) location.reload(); });
})();
