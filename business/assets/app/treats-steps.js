/* ==========================================================================
   Cupd. Treats onboarding steps: from "I want Treats" to the first stamp.
   Owners only, and only while Treats is switched on for the account
   (ctx.treatsOn). Every tick comes from saved state on the server; nothing
   is remembered in the browser.

   CupdTreatsSteps.load(ctx) → Promise of [{id, label, desc, href, done}]
     done: true | false | null   (null = no tick: optional, or the server
                                  can't tell us; shown as an Edit link)
   The card-design step appears only when the server has the card editor
   (design_icons in the programme response).
   Resolves [] for non-owners or when Treats is off. Never rejects, never
   touches the DOM. Wired into the checklist and overview by shell.js /
   overview.js (the commercial-refresh pass).

   Reads saved state via ctx.S.treatsStatus / programme / teamList / ledger
   (see the adapter; owners can read the activity log, and there are no
   practice entries, so any entry counts). A call or field an older server
   doesn't have gives done:null for that step, never an error.
   ========================================================================== */
(function () {
  'use strict';

  function safe(S, op, args) {
    try {
      if (!S || typeof S[op] !== 'function') return Promise.resolve({ ok: false, code: 'not_available' });
      return Promise.resolve(S[op].apply(S, args)).then(function (r) { return r || { ok: false }; }, function () { return { ok: false }; });
    } catch (e) { return Promise.resolve({ ok: false }); }
  }

  function load(ctx) {
    try {
      var S = ctx && ctx.S, b = ctx && ctx.business;
      if (!ctx || !ctx.treatsOn || !b || b.role !== 'owner') return Promise.resolve([]);
      return Promise.all([
        safe(S, 'treatsStatus', [b.id]),
        safe(S, 'programme', [b.id]),
        safe(S, 'teamList', [b.id]),
        safe(S, 'ledger', [b.id, { limit: 1, include_practice: true }]),
      ]).then(function (x) {
        var st = x[0], pg = x[1], team = x[2], led = x[3];
        var on = st.ok && typeof st.state === 'string' ? (st.state === 'active' || st.state === 'honour') : null;   // pilot entitlements are 'active'
        var prog = pg.ok ? pg.programme : undefined;
        var hasProg = pg.ok ? !!(prog && prog.id && (pg.rewards || []).length >= 1) : null;
        var staff = null;
        if (team.ok) {
          var scanner = function (r) { return r && r.role === 'barista'; };
          staff = (team.members || []).some(scanner) || (team.invitations || []).some(scanner);
        }
        var stamped = led.ok && Array.isArray(led.entries) ? led.entries.length > 0 : null;
        // The card editor needs t-11 (design_icons in the setup response); without it the step is left out.
        var cardDesign = pg.ok && Array.isArray(pg.design_icons) && pg.design_icons.length > 0;
        return [
          { id: 'treats-start', label: 'Start Cupd. Treats', desc: 'One subscription for this café. Your café profile stays free.', href: '/business/app/billing/', done: on },
          { id: 'treats-programme', label: 'Set your stamps and treats', desc: 'How many stamps earn a treat, and what the treat is.', href: '/business/app/programme/', done: hasProg },
          // No tick: the server always returns a filled-in design, so a saved default looks like an untouched card.
          cardDesign ? { id: 'treats-card', label: 'Design your card (optional)', desc: 'Cream and ink with a cup until you change it.', href: '/business/app/programme/#pg-icon-l', done: null } : null,
          { id: 'treats-staff', label: 'Add Treats Staff', desc: 'Staff scan in the browser at cupd.co.uk/business/scan/, on any phone or tablet with a camera.', href: '/business/app/staff/', done: staff },
          // Not your own code: the server refuses cannot_scan_own_code / staff_cannot_join for anyone on the team.
          { id: 'treats-first', label: 'Give your first stamp', desc: 'Ask a customer in the Treats pilot who isn’t on your team to show their Treats code, then scan it at cupd.co.uk/business/scan/.', href: '/business/scan/', done: stamped },
        ].filter(Boolean);
      }, function () { return []; });
    } catch (e) { return Promise.resolve([]); }
  }

  window.CupdTreatsSteps = { load: load };
})();
