/* ==========================================================================
   Where to go after signing in (contract §15)
   --------------------------------------------------------------------------
   The return path is kept in sessionStorage, never in a URL, and is only
   used if it is a plain path on this site under one of three prefixes.
   It is checked on the raw string, with no decoding, so encoded tricks
   (%2F%2F) fail rather than being decoded into something dangerous.
   Anything else goes to /business/app/.
   ========================================================================== */
(function (root) {
  'use strict';

  var KEY = 'cupd.next';
  var HOME = '/business/app/';
  var PREFIXES = ['/cafes/claim/', '/cafes/invite/', '/business/app/'];
  var SHAPE = /^\/[A-Za-z0-9\/_\-.]*(\?[A-Za-z0-9=&_\-]*)?$/;

  function valid(n) {
    if (typeof n !== 'string' || !n || n.length > 300) return false;
    if (n.indexOf('//') !== -1 || /[\\@:%]/.test(n)) return false;
    if (!SHAPE.test(n)) return false;
    if (/(^|\/)\.\.?(\/|\?|$)/.test(n)) return false;               // no ./ or ../ segments
    return PREFIXES.some(function (p) { return n.indexOf(p) === 0; });
  }
  function safe(n) { return valid(n) ? n : HOME; }

  function store() { try { return root.sessionStorage; } catch (e) { return null; } }
  function remember(n) { var s = store(); if (!s) return; if (valid(n)) s.setItem(KEY, n); else s.removeItem(KEY); }
  /* Read once: the stored path is cleared so it can't be replayed later. */
  function take() {
    var s = store(), n = s ? s.getItem(KEY) : null;
    if (s) s.removeItem(KEY);
    return safe(n);
  }
  function peek() { var s = store(); return safe(s ? s.getItem(KEY) : null); }
  function loginUrl(n) { remember(n); return '/business/login/'; }

  var api = { valid: valid, safe: safe, remember: remember, take: take, peek: peek, loginUrl: loginUrl, HOME: HOME, KEY: KEY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CupdNext = api;
})(typeof window !== 'undefined' ? window : this);
