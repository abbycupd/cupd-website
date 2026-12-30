/* Cupd. Objects early access: public configuration (nothing secret here).
   Uses the Cupd. Supabase project and its public anon key, as the Treats
   forms do. The form only works once
   supabase/migrations/20261230120000_objects_early_access.sql is applied.
   consentVersion must name a row in objects_early_access_consent whose
   wording matches the label beside the tick box on /objects/ exactly.
   On development hosts (localhost, private network) this file is ignored
   and the form runs in a mock mode that sends nothing. */
window.CUPD_OBJECTS_EARLY_ACCESS = {
  enabled: true,
  consentVersion: '2026-12-30',
  supabaseUrl: 'https://qptwehtgqjgxpsjtzdhf.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFwdHdlaHRncWpneHBzanR6ZGhmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc1ODQwOTYsImV4cCI6MjEwMzE2MDA5Nn0.P0xEj0mYHWo42WC0HzPguFAsPX29lHS7c_ouIWmsYlw',
};
