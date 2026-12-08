/* Cupd. Business — enquiry service.
   ---------------------------------------------------------------------------
   One interface, two backends, chosen in business/assets/config.js
   (enquiries.backend):

   'mock'      Development only. Saves the enquiry in this browser's
               localStorage and nowhere else. Only available on localhost:
               on any other host the form says enquiries are not open yet,
               so nobody is told they have applied when nothing was sent.

   'supabase'  Inserts one row into public.business_enquiries with the
               public anon key (docs/business/business_enquiries.sql). The
               anon role may only INSERT, so the row is not read back. The
               browser makes the id, so retrying after a network error can't
               create a duplicate (primary-key conflict = already saved).
               Point it at the isolated development project only.

   Nothing here ever holds a service-role key.
   ------------------------------------------------------------------------- */
(function () {
  'use strict';

  var LOCAL_KEY = 'cupd-business-dev-enquiries';
  var SIM_KEY = 'cupd-business-dev-simulate';
  var cfg = (window.CUPD_BUSINESS && window.CUPD_BUSINESS.enquiries) || { backend: 'mock' };
  var schema = window.CupdEnquirySchema;
  // localhost, or a private network address so a phone on the same Wi-Fi can try the mock
  var isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var b = new Uint8Array(16);
    crypto.getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function simulated() {
    try {
      var q = new URLSearchParams(location.search).get('simulate');
      return q || sessionStorage.getItem(SIM_KEY) || '';
    } catch (e) { return ''; }
  }

  function ServiceError(kind, message) { this.kind = kind; this.message = message; }
  ServiceError.prototype = Object.create(Error.prototype);

  function listLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch (e) { return []; }
  }

  var backends = {
    mock: {
      available: function () { return isLocal; },
      submit: function (row) {
        return wait(1100).then(function () {
          var sim = simulated();
          if (sim === 'error') throw new ServiceError('network', 'Simulated network error.');
          if (sim === 'server') throw new ServiceError('server', 'Simulated server error.');
          var all = listLocal();
          if (all.some(function (a) { return a.id === row.id; })) return; // idempotent
          all.push(Object.assign({ created_at: new Date().toISOString(), status: 'new' }, row));
          localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
        });
      },
    },

    supabase: {
      available: function () { return !!(cfg.supabase && cfg.supabase.url && cfg.supabase.anonKey); },
      submit: function (row) {
        var s = cfg.supabase;
        var ctrl = 'AbortController' in window ? new AbortController() : null;
        var timer = ctrl && setTimeout(function () { ctrl.abort(); }, 15000);
        return fetch(s.url.replace(/\/$/, '') + '/rest/v1/' + encodeURIComponent(s.table), {
          method: 'POST',
          headers: {
            apikey: s.anonKey,
            Authorization: 'Bearer ' + s.anonKey,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
          },
          body: JSON.stringify(row),
          credentials: 'omit',
          signal: ctrl ? ctrl.signal : undefined,
        }).then(function (res) {
          if (timer) clearTimeout(timer);
          if (res.ok || res.status === 409) return; // 409: an earlier attempt got through
          if (res.status === 400 || res.status === 422) throw new ServiceError('invalid', 'The enquiry was not accepted.');
          throw new ServiceError('server', 'Server responded ' + res.status + '.');
        }, function () {
          if (timer) clearTimeout(timer);
          throw new ServiceError('network', 'Could not reach the server.');
        });
      },
    },
  };

  function backend() { return backends[cfg.backend] ? cfg.backend : null; }

  window.CupdEnquiries = {
    /* 'mock' | 'supabase' when the form can take enquiries here, else null. */
    status: function () {
      var b = backend();
      return b && backends[b].available() ? b : null;
    },
    newId: uuid,
    consentText: function (type) { return (cfg.consentText && cfg.consentText[type]) || ''; },
    submit: function (data, id) {
      var b = this.status();
      if (!b) return Promise.reject(new ServiceError('closed', 'Enquiries are not open.'));
      var row = schema.toRow(data, id, this.consentText(data.type), 'website:' + location.pathname);
      return backends[b].submit(row).then(function () { return { id: id, backend: b, row: row }; });
    },
    listLocal: listLocal,
    clearLocal: function () { localStorage.removeItem(LOCAL_KEY); },
    setSimulation: function (v) {
      try { v ? sessionStorage.setItem(SIM_KEY, v) : sessionStorage.removeItem(SIM_KEY); } catch (e) {}
    },
    simulation: simulated,
  };
})();
