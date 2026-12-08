/* ==========================================================================
   Cupd. Business — configuration
   --------------------------------------------------------------------------
   PROTOTYPE. Nothing on these pages takes payment or sends data anywhere.
   Every page's Content Security Policy blocks network requests
   (connect-src 'none') and form submissions (form-action 'none').

   Safe to be public: nothing here is secret. Never put a Supabase
   service-role key or a Stripe secret key in this file, or anywhere under
   /business/. They belong in Supabase Edge Function secrets.
   ========================================================================== */

window.CUPD_BUSINESS = {
  contactEmail: 'support@cupd.co.uk',
  appStoreUrl: 'https://apps.apple.com/gb/app/cupd/id6807595424',

  /* ------------------------------------------------------------------------
     Products and their status. Every status badge on the business pages
     reads from here ([data-product-status="loyalty"] etc.), so changing a
     product's stage is a one-line edit. The HTML carries the same text as a
     fallback; tests check they agree.

     Stages, in order of maturity:
       'development'  being designed; nothing to sign up for yet
       'interest'     taking expressions of interest; not bookable
       'pilot'        applications open for a limited pilot
       'available'    on sale
     ------------------------------------------------------------------------ */
  stages: {
    development: 'in development',
    interest: 'taking expressions of interest',
    pilot: 'founding partner pilot',
    available: 'available now',
  },
  products: {
    loyalty: { name: 'Cupd. Treats', path: '/business/loyalty/', stage: 'pilot' },
    advertising: { name: 'Cupd. Advertising', path: '/business/advertise/', stage: 'interest' },
    offers: { name: 'Cupd. Offers', path: '/business/offers/', stage: 'development' },
    insights: { name: 'Cupd. Insights', path: '/business/insights/', stage: 'development' },
  },

  /* ------------------------------------------------------------------------
     Prices (provisional). Mirrors the app's draft catalogue
     (commercial_plans: free, founding_partner, standard_partner, partner_plus; amounts in
     pence, GBP, per location, monthly) so the codes line up. Every price on
     the business pages is filled from here ([data-price="standard_partner"]);
     the HTML carries the same text as a fallback and tests check they agree.
     When the catalogue is live and readable by anon, read it instead.
     ------------------------------------------------------------------------ */
  pricing: {
    currency: 'GBP',
    source: 'config', // later: 'catalogue' (commercial_plans via the anon key)
    /* Field names mirror the app's commercial_plans columns (amount =
       price_minor). Purchasable = status 'active' or 'invite_only';
       'coming_soon' is shown but never purchasable. max_enrolled_locations
       is programme-wide (first 20 locations across all businesses). */
    plans: {
      free: { amount: 0, status: 'active' },
      founding_partner: { amount: 999, status: 'invite_only', trial_days: 30, setup_fee_minor: 0,
        intro_paid_months: 12, renews_as_plan_code: 'standard_partner', max_enrolled_locations: 20 },
      standard_partner: { amount: 1999, status: 'active' },
      // Proposed: shown, never purchasable until its features exist. No page
      // may link it to checkout or an application (a test checks this).
      partner_plus: { amount: 3999, status: 'coming_soon' },
    },
    /* Advertising packages: website content only. Kept separate from
       loyalty subscriptions; they'll get their own tables (pricing,
       campaign dates, placements, reporting) when Advertising is built.
       No paid advertising infrastructure yet. `days` is the campaign length. */
    adPackages: {
      featured_cafe: { amount: 2500, days: 7 },
      promoted_explore: { amount: 4900, days: 30 },
      sponsored_feed: { amount: 7500, days: 7 },
      brand_campaign: { amount: 19900, days: 30 },
      bespoke: { amount: null },
    },
  },

  /* ------------------------------------------------------------------------
     Enquiries: every business form (/business/apply/ and the form on
     /business/partners/) goes through business/assets/enquiries.js.
     Field definitions per type live in business/assets/enquiry-schema.js.
     ------------------------------------------------------------------------ */
  enquiries: {
    /* 'mock'     saved in this browser only (localStorage). Only works on
                  localhost; anywhere else the form says enquiries are not
                  open yet, so nothing is lost or falsely acknowledged.
       'supabase' inserted into `business_enquiries` with the public anon
                  key. Needs docs/business/business_enquiries.sql applied to
                  the isolated development project, the URL and key below,
                  and the form pages' CSP connect-src set to that URL. */
    backend: 'mock',
    supabase: {
      url: '', // e.g. 'https://<dev-project-ref>.supabase.co' (never production)
      anonKey: '', // public anon key only
      table: 'business_enquiries',
    },
    /* Stored with each enquiry, so it is clear what was agreed to. */
    consentText: {
      loyalty: 'I agree to Cupd. contacting me by email or phone about the Cupd. Treats founding partner pilot.',
      advertising: 'I agree to Cupd. contacting me by email or phone about advertising on Cupd.',
      partnership: 'I agree to Cupd. contacting me by email or phone about a partnership with Cupd.',
      licensing: 'I agree to Cupd. contacting me by email or phone about technology and licensing with Cupd.',
      general: 'I agree to Cupd. contacting me by email or phone about my enquiry.',
    },
  },

  /* ------------------------------------------------------------------------
     Service layer (business/assets/service/). 'fixtures' = fictional
     development data, only on development hosts (localhost, *.local,
     private network addresses); everywhere else it refuses. 'supabase' =
     the real backend through supabase-adapter.js: not ready, and only after
     the app's functions are applied (with approval) behind the
     business_loyalty feature flag. Use the PUBLIC anon key only.
     ------------------------------------------------------------------------ */
  service: {
    backend: 'fixtures',
    supabase: { url: '', anonKey: '' },
  },

  portal: {
    /* /business/login/, /account/ and /billing/ are private prototypes on
       mock data. Sign-in accepts anything and is never sent anywhere. */
    mock: true,
    /* Stand-in for commercial_plan_availability(code) in the mock: how many
       locations are already enrolled, programme-wide. */
    mockEnrolledLocations: { founding_partner: 6 },
    /* Stripe stays in test mode until live payments are approved. The
       prototype loads no Stripe code at all. */
    stripeMode: 'test',
  },
};
