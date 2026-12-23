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
    pilot: 'limited pilot',
    available: 'available now',
  },
  products: {
    loyalty: { name: 'Cupd. Treats', path: '/treats/', stage: 'interest' },
    advertising: { name: 'Cupd. Advertising', path: '/business/advertise/', stage: 'interest' },
    offers: { name: 'Cupd. Offers', path: '/business/offers/', stage: 'development' },
    insights: { name: 'Cupd. Insights', path: '/business/insights/', stage: 'development' },
  },

  /* ------------------------------------------------------------------------
     Prices. Two products only (decided 8 Dec 2026): the free café profile
     and Cupd. Treats at £19.99 per café per month. Proposed
     catalogue codes 'free' and 'treats' (see docs/cafes/APP-INTEGRATION.md).
     Pages fill prices from here ([data-price="treats"]); the HTML carries the
     same text as a fallback and tests check they agree.
     ------------------------------------------------------------------------ */
  pricing: {
    currency: 'GBP',
    source: 'config', // later: 'catalogue' (commercial_plans via the anon key)
    plans: {
      free: { amount: 0, status: 'active' },
      // Cupd. Treats: one subscription per café. Purchases stay
      // switched off on the live site until launch is approved
      // (billing.checkoutEnabled below); the demo and local preview simulate them.
      treats: { amount: 1999, status: 'active', interval: 'month', per_location: true },
    },
    /* PROVISIONAL, not shown on any page and not for sale: euro pricing for
       cafés in the Republic of Ireland (decided 9 Dec 2026, to confirm
       before payments open). The server picks the currency from the café's
       country (contract v2.3.0 §11.2). */
    provisional: {
      treats_eur: { currency: 'EUR', amount: 2499, interval: 'month', per_location: true },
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
      loyalty: 'I agree to Cupd. contacting me by email or phone about Cupd. Treats.',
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
     the real backend through supabase-adapter.js: the same Supabase project,
     accounts and permissions as the Cupd. app. Café management is gated on
     the server by the cafe_management flag; Treats by business_loyalty
     (off). This is the PUBLIC publishable key, the same one the app ships.
     Never put a service-role or secret key here.
     Development hosts (localhost, private addresses) keep using fixtures
     even when backend is 'supabase', so local previews and tests never
     reach production. A local test server may set devHosts: 'supabase'
     with a LOCAL Supabase URL; never commit that.
     ------------------------------------------------------------------------ */
  service: {
    backend: 'supabase',
    devHosts: 'fixtures',
    /* Website buttons for the Supabase Auth providers the app already uses.
       Each needs its web set-up in Supabase Auth first (see INTEGRATION.md). */
    /* Treats pilot (22 Dec 2026): email and password only. The Apple and
       Google web set-up in Supabase Auth isn't confirmed for production.
       To bring them back: oauth: ['apple', 'google']. */
    oauth: [],
    supabase: { url: 'https://qptwehtgqjgxpsjtzdhf.supabase.co', anonKey: 'sb_publishable_vsaLS-znkTosj4Ze2Cotgw_rFKx7HTu' },
  },

  /* Cupd. Treats checkout. With the real backend, the dashboard calls the
     treats-checkout and treats-billing-portal Edge Functions, which hold the
     Stripe keys. Nothing Stripe-related is ever in this file.
     checkoutEnabled stays false until Treats launch is approved; the demo
     and the local preview simulate checkout and never contact Stripe. */
  billing: {
    checkoutEnabled: false,
    stripeMode: 'test',
    functionsUrl: '',   // https://<project-ref>.supabase.co/functions/v1
  },
};
