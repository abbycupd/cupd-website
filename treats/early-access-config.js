/* Cupd. Treats customer early access.
   Off until Abby approves and 20261213120000_treats_early_access.sql is applied.
   Uses the same Supabase project and public anon key as the café waiting list
   (waitlist-config.js), so there is nothing secret here.
   consentVersion must name a row in treats_early_access_consent whose wording
   matches the label beside the tick box on /treats/ exactly. */
window.CUPD_TREATS_EARLY_ACCESS = {
  enabled: false,
  consentVersion: '2026-12-13',
};
