# Cupd. Business: prototype

This is a local prototype of `cupd.co.uk/business/`, the commercial side of Cupd. It covers four products, a partners page, one enquiry form for every kind of business, and private prototypes of sign-in, account and billing.

The pages are plain HTML, CSS and JS with no build step, like the rest of the site. They reuse the main site's `/styles.css` and add `business/assets/business.css` on top.

**Nothing here is live.** Every page is `noindex`. The marketing pages' Content Security Policy blocks network requests (`connect-src 'none'`) and form posts (`form-action 'none'`). The dashboard, sign-in and scanner allow `connect-src 'self'` only, and on any host other than a development one (localhost, a private LAN address, `*.local`) the service layer reports *unavailable* and does nothing. Nothing is charged, no Stripe code is loaded, and Supabase is not contacted (`backend.supabase` is off and no client is vendored). The main site's links to `/business/` are in place but hidden by a flag.

There are three parts:

- **Public website** (`/business/`): Cupd. Treats led by the universal Cupd. Treats Card, plus how it works, the pass, insights, pricing, founding partners, FAQ and register interest. Advertising, Offers and Partners are linked from the footer only.
- **Owner dashboard** (`/business/app/`): overview, programme, customers, analytics, transactions (with the audit log), staff, subscription (Stripe test-mode simulation) and onboarding.
- **Scanner** (`/business/scan/`): the only staff scanner. A web page staff add to their home screen (PWA), with camera scanning and typed codes.

The dashboard and scanner run on **labelled fictional fixtures** in the browser. All backend calls go through `business/assets/service/`: `service.js` (the facade every page uses), `fixtures.js` (dev only) and `supabase-adapter.js`, the **only** file that names backend functions. It follows the app session's API contract (v1.1.0, `cupd/docs/business-loyalty/api-contract-v1.md`).

## Products and stages

Each product's stage is set once in `business/assets/config.js` and shown as a badge wherever the product appears. The wording is deliberately cautious: nothing is described as on sale.

| Product | Page | Stage shown | What the page offers |
|---|---|---|---|
| Cupd. Treats | `/business/loyalty/` | founding partner pilot | Led by the universal Cupd. Treats Card: one pass for every participating coffee shop, Apple Wallet and Google Wallet, scanned on an existing phone or tablet, no paper cards or specialist hardware, custom rewards, optional café-branded passes (planned, Partner Plus). A concept demo shows the Wallet pass and the barista's scanning screen. Every feature is tagged *in development* or *planned*, the demo is captioned "Concept design, not live", and a test fails if the page claims anything is live. |
| Cupd. Advertising | `/business/advertise/` | taking expressions of interest | Five illustrated formats, provisional packages, principles. Register interest. Available without Loyalty, and you don't need a café. |
| Cupd. Offers | `/business/offers/` | in development | Five offer types, design principles. No prices, no checkout. |
| Cupd. Insights | `/business/insights/` | in development | An example dashboard using **fictional data**, clearly labelled. Aggregate only; no individual customer data. |

The fourth stage, `available now`, exists in config but isn't used yet. The app already runs claims and loyalty (v0) in production, so whether Loyalty becomes "available" is your decision.

## Navigation

Every public page shares the same nav and footer; the current page is marked with `aria-current`. A test fails if they differ.

```
Cupd. Business (→ /business/)
nav:    loyalty · how it works · the pass · insights · pricing · faq · sign in · founding partners →
footer: loyalty (Cupd. Treats, how it works, the Cupd. Treats Card, customer insights, pricing, founding partners, faq)
        more from Cupd. (advertising, offers, partners, get in touch)
        your café (sign in, register interest, email us)
        Cupd. (app, journal, privacy, terms, support)
Main site: three hidden "for businesses" links, shown by config/site.js → features.businessLinks.
```

## Pages

| URL | What | Index after launch? |
|---|---|---|
| `/business/` | Home: the pass, at the counter, customer insights, pricing, FAQ | yes |
| `/business/loyalty/`, `/how-it-works/`, `/wallet/`, `/insights/`, `/pricing/`, `/founding-partners/`, `/faq/` | Loyalty pages | yes |
| `/business/register-interest/` | Loyalty interest form (mock only) | once enquiries are connected |
| `/business/advertise/`, `/offers/`, `/partners/`, `/apply/` | Other products, linked from the footer | once enquiries are connected |
| `/business/login/` | Sign in | never |
| `/business/app/…` | Owner dashboard (8 pages) | never |
| `/business/scan/` | Staff scanner (PWA) | never |
| `/business/scan/dev-codes/` | Development only: live fictional customer codes to scan | never |
| `/business/account/`, `/billing/` | Redirects to the dashboard | never |

Private pages are `noindex, nofollow, noarchive` with `no-referrer`. Each marketing page carries `<!-- LAUNCH: … -->` next to its robots tag.

### Roles

| Role | Sees |
|---|---|
| Owner | everything, including the audit log and subscription |
| Manager | overview, programme (business-wide managers can save), customers, analytics, transactions, staff (can add baristas) |
| Barista | the scanner, and their own last 12 hours of transactions |

Staff never see a customer's balance or history at other cafés. A customer's code is the same at every participating café.

## Pricing (decided terms; site still shows them as provisional until launch)

All prices live in `business/assets/config.js` → `pricing`. Pages render them from there, and the static HTML carries the same values as a fallback. A test fails if the two disagree. Plan codes mirror the app's `commercial_plans`.

| Code | Price |
|---|---|
| `free` (café profile) | free |
| `founding_partner` | £9.99 per location per month for the first 12 paid months after a 30-day free trial, then £19.99. First 20 participating locations. No setup fee. Full Standard Partner features. |
| `standard_partner` | £19.99 per location per month: digital loyalty programmes, the universal Cupd. Treats Card, Apple Wallet and Google Wallet, custom rewards, staff accounts and QR scanning, basic business analytics |
| `partner_plus` | **Proposed** £39.99 per location per month: everything in Standard, café-branded Wallet passes, advanced analytics, promotional offers, enhanced multi-location management. Catalogue status `coming_soon`: shown, **never purchasable** until its features exist. The pages badge it "proposed · not yet available" with no link, button or form, and a test enforces this. |
| Ads: `featured_cafe` / `promoted_explore` / `sponsored_feed` / `brand_campaign` / `bespoke` | £25 (7 days) / £49 (30 days) / £75 (7 days) / £199 (30 days) / enquire |

**Matches the app's catalogue** (`supabase/sql/business-loyalty/11-commercial-catalogue.sql` in the app repo; tested locally only, not applied). The fields in `config.js` mirror the `commercial_plans` columns:

| Code | status | Founding terms |
|---|---|---|
| `free`, `standard_partner` | `active` | |
| `founding_partner` | `invite_only` | `trial_days` 30, `setup_fee_minor` 0, `intro_paid_months` 12, `renews_as_plan_code` `standard_partner`, `max_enrolled_locations` 20 (programme-wide: the first 20 locations across all businesses) |
| `partner_plus` | `coming_soon` (public, so it can be shown, but not purchasable) | |

A plan is purchasable only if its status is `active` or `invite_only`. Checkout must call `commercial_plan_availability(code)` and refuse unless `purchasable` is true and there are enough places left for the business's locations. The billing mock does this, and a test covers both the full and the open case. In Stripe, Founding Partner is a subscription schedule: the trial, then 12 months at £9.99, then the £19.99 price.

**Entitlements** come only from `plan_code`, never from the payment provider:

- `business_subscriptions.provider` can be `manual`, `stripe`, `apple` or `google`, so the providers can coexist.
- Standard Partner and Founding Partner grant `cafe_profile`, `loyalty` and `analytics_basic`. `loyalty` covers programmes, rewards, staff accounts, scanning, and the café's card on the universal Cupd. Treats Card in Apple and Google Wallet.
- Partner Plus adds `wallet_branded`, `analytics_advanced`, `offers` and `multi_location_plus`.
- The universal Cupd. Treats Card is free for customers.

**Advertising** stays separate from loyalty subscriptions. It's only a `coming_soon` row in `commercial_products`, and ad packages are never `commercial_plans`. It will eventually get its own `ad_*` tables for pricing, campaign dates, placements and reporting. No paid advertising infrastructure is to be built yet, so the packages are website content only.

The advertising page says plainly that campaigns are in development, registering interest isn't a booking, and Cupd. doesn't guarantee impressions, clicks, visits or sales. No licensing prices appear anywhere.

## Commercial enquiries

All enquiries go through one pipeline, so every form behaves the same way:

```
enquiry-schema.js  (fields, conditions, validation, row shape: one source of truth)
      │
enquiry-form.js    renders any [data-enquiry-form data-types="…" data-default="…"]
      │            /business/apply/        all five types; ?type= preselects, ?interest= ticks a product
      │            /business/partners/     partnership and licensing only
      ▼
enquiries.js       submit(row) → backend from config
      ├── mock      localStorage, localhost only. Elsewhere: "Enquiries aren't open yet" + email
      └── supabase  POST /rest/v1/business_enquiries (anon key, return=minimal, client UUID → retry-safe)
```

| Type | Asks for (beyond name, email, organisation, consent) | Café location? |
|---|---|---|
| `loyalty`: Cupd. Treats founding partner | café location, number of locations, current loyalty, daily customers | **required** |
| `advertising`: Advertising campaign | advertiser type (required); formats, areas, timing, budget (optional) | optional, and only if they say they're a café |
| `partnership`: Brand partnership | partner type, message (required); group size for hospitality groups and chains | no |
| `licensing`: Technology and licensing | organisation type, interests, message (required) | no |
| `general`: General business enquiry | message (required); products of interest | no |

Rules:

- **Only visible answers are stored.** If someone types a café location under Loyalty and then switches to Advertising, the location isn't sent.
- **Shared answers survive switching type.** Name, email and organisation are kept.
- **Validation per type.** Errors appear inline and in a focused summary.
- **Consent.** The exact consent wording for the type is stored with the row.
- **Bots.** There's a honeypot field.

**Mock mode.** The confirmation reads "Development preview: this enquiry has not been sent to Cupd." On any non-local host the form is replaced by a notice, so nobody is ever told they've applied when nothing was sent.

**Stored row** (`CupdEnquirySchema.toRow`):

- Columns: `id, enquiry_type, contact_name, contact_role, email, phone, organisation_name, website, message, details, contact_consent, consent_text, source`.
- `details` holds the type-specific answers, e.g. `{"advertiserType":"roaster","adFormats":["feed"]}`.
- `source` is `website:<path>`.

### Database: `docs/business/business_enquiries.sql` (draft, not applied)

This file replaces the v1 `business_applications` draft. It creates one website-owned table, `business_enquiries`:

- The anon role can INSERT the columns above and nothing else: no reads, updates or deletes, and it can't set `status`.
- Every column has a length limit. `details` must be a JSON object of at most 4 KB.
- The type must be one of the five above. A message is required for partnership, licensing and general. A café location is required for loyalty only.
- A client-side UUID means a retried request can't create a duplicate.
- `converted_business_id` is reserved for the later admin step that turns an enquiry into a business.

Checked in PGlite (in-memory Postgres): 3 valid rows were accepted, and 11 bad inserts and anon reads, updates or deletes were refused.

**Coordinated with the app's schema** (via the app development session). The website owns `business_enquiries` only. The app owns these tables, and the website doesn't create or duplicate them:

- `businesses`, `business_locations`, `business_members` (roles: owner, manager, barista)
- `commercial_products`, `commercial_plans`, `commercial_plan_prices`
- `business_subscriptions` (one per business, quantity = locations, written only by the Stripe webhook)
- `billing_*`, `loyalty_*` (including `loyalty_members`, `loyalty_passes`)
- `business_brand_profiles`, `wallet_apple_registrations`, `wallet_update_queue`, and the `business-brand` storage bucket

The portal prototype's mock data already uses that shape. Nothing is applied to any database without your approval.

### Turning enquiries on

1. There's no separate development project: everything uses the existing Supabase project, isolated by feature flags and test accounts. Applying `business_enquiries.sql` there needs your approval. Until then enquiries stay mock-only.
2. In `business/assets/config.js`, set `backend: 'supabase'`, `url` and the **anon** key.
3. On the form pages (`/business/apply/` and `/business/partners/`), change `connect-src 'none'` to the Supabase URL.
4. Before launch, put an Edge Function (`business-enquire`) with Cloudflare Turnstile (free) and a per-IP rate limit in front of it, then revoke the anon insert grant.
5. Update the privacy policy to cover business enquiries.
6. Decide who reviews enquiries. A new-enquiry email can use the shop's existing Resend setup.

## Account and billing (future design)

Loyalty programmes, staff access, scanning and rewards live **in the Cupd. app**. The website handles account and billing only.

**Payment position (your decision, 3 Dec 2026).** Website billing through Stripe is the preferred approach, but it is **not approved for production** while the Apple and Google billing requirements are unresolved.

- Stripe Checkout is developed in **test mode only**.
- Entitlements (what a business can use) are kept **independent of the payment provider**. Stripe, Apple and Google billing can then sit side by side without rebuilding loyalty.
- The mobile app shows **no purchase links, prices or subscription prompts** until the policies are clarified.

The store-policy risk the app session found:

- Google Play's Payments policy requires Play Billing for in-app features. It lists business productivity software as an example and gives no B2B exception.
- Apple's only plausible exception, 3.1.3(c) Enterprise Services, is ambiguous for a single café owner.
- Outside the US, Apple allows no in-app links or calls to action that lead to an outside purchase.

The options are:

1. Sell on the website only, with no prices, purchase links or buttons in the app.
2. Also offer in-app purchase and Play Billing.
3. Ask Apple and Google for written rulings.

Details are in the app repo, in `docs/business-loyalty/architecture.md` §9. Building the website checkout in Stripe test mode is unaffected.

The mock follows the app's model:

- A **business** has **locations** (claimed cafés) and **members** with roles.
- There is **one subscription per business**, priced per location: `quantity` = covered locations, e.g. "£9.99 per location · 2 locations = £19.98".
- Only owners can manage billing.

On localhost, the toolbar switches between 9 scenarios: `founding_trial`, `active`, `standard`, `past_due`, `cancel_at_period_end`, `business_only`, `claim_pending`, `manager`, `no_business`.

| Prototype | Connected version |
|---|---|
| Any email and password signs in (`sessionStorage`; password never kept) | Supabase Auth with the app's existing accounts |
| Mock business, locations, members | The app's `businesses`, `business_locations`, `business_members` (RLS: members read their own business) |
| Mock subscription | `business_subscriptions`, written only by `billing_apply_subscription_event` from the Stripe webhook |
| "Start trial" dialog | Edge Function → Stripe Checkout (test mode, `mode: subscription`, `trial_period_days: 30`, `metadata.business_id`, quantity = locations) |
| "Manage billing" dialog | Edge Function → Stripe Customer Portal |
| Mock invoices | Stripe invoices via an Edge Function, or mirrored by the webhook |

**Founding partner limit (20 locations).** Enforce it on the server, through the plan's `locationLimit` and manual approval. Don't rely on the page.

**Secrets.** Only the anon key and, later, a Stripe *publishable* key may appear in the browser. A test fails if anything under `business/` or `config/` looks like a service-role key or Stripe secret.

## Run it locally

```sh
cd tests/business
npm install                   # once
node dev-server.mjs           # leave running
```

- **Laptop:** http://localhost:8770/business/
- **Phone (same Wi-Fi):** https://192.168.1.206:8771/business/scan/ (the server prints the Mac's current address). The camera needs HTTPS, so the server uses a local certificate authority created on first run in `~/cupd-review/business/dev-cert/` (never in the repo). Install it on the phone once:
  - **iPhone:** AirDrop or email `cupd-dev-ca.pem` to the phone → Settings → *Profile Downloaded* → Install. Then Settings → General → About → Certificate Trust Settings → turn on *Cupd dev CA*.
  - **Android:** Settings → Security → Encryption & credentials → Install a certificate → CA certificate.
  - To skip the certificate, use http://192.168.1.206:8770/business/: everything works except the camera (typed codes still work).
- **Add to home screen** from Safari's share menu to use the scanner as an app.
- The server shares the fixture data between devices, so a stamp on the phone shows up on the laptop dashboard.

**Demo accounts** (password `cupd-demo`, all fictional; buttons on the sign-in page fill them in):

| Email | Role |
|---|---|
| `owner@example.com` | Owner of Halfway Coffee (2 locations) |
| `manager@example.com` | Manager |
| `barista@example.com` | Barista, lands on the scanner |
| `fern@example.com` | Owner of a second, separate business (Fern) |
| `new@example.com` | No business yet: onboarding from the start |

**Codes to scan:** open `/business/scan/dev-codes/` on a laptop. It shows fictional customers' app codes (they renew every 45 s and work once), their 8-digit typed codes, and a Wallet pass. Scan them with the phone.

**Phone approval (in development, not advertised).** A Treats Card in Wallet can always collect stamps. To redeem a reward from it, the customer approves on their phone (contract v1.2.0 §3a). Each café opts in on the programme page; fictional Halfway Coffee is on, Little Fern is off.
- To try it, scan Jamie's Treats Card on the dev codes page at Halfway, then tap "ask to redeem".
- The scanner waits, and the request appears in the "customer's phone" panel at the top of the dev codes page. Approve and the scanner completes the redemption; decline or let it time out and nothing is redeemed.
- Two tabs in one browser share the data. Two devices share it through the dev server.
- Customers' "not me?" reports appear under transactions → customer reports, for owners and managers to reverse.

On development hosts a **"prototype · local review"** toolbar appears at the bottom-right, with links, form fill-ins and error simulations. The subscription page has its own dev controls (failed payment, ended, founding places). Neither is rendered on any other host.

## Tests and screenshots

```sh
cd tests/business
npm test                      # 46 browser tests
node screenshots.mjs          # → ~/cupd-review/business/<date>/
```

Keep the Mac awake and the lid open: the tests time out if it sleeps. Set `PW_CHROME` to use an already-installed Chromium.

The tests cover:

- **Every route** at 390px and 1440px: CSP, `noindex`, no console errors, no horizontal overflow, exactly one h1.
- **Public site:** identical nav and footer, Advertising/Offers/Partners in the footer only, prices from config, no "live" claims, Partner Plus never purchasable, Wallet and privacy wording, enquiry forms.
- **Service layer:** refuses on a live host; one customer code at every café with each café seeing only its own card; single-use and expiring codes; typed codes; Wallet passes stamp but never redeem; idempotency; cooldown and daily cap; feature flag and entitlement.
- **Scanner:** full flow with undo, reuse rejected, a real QR read from a fake camera through the jsQR fallback, camera blocked, typed codes, offline, retry without double-stamping.
- **Dashboard:** roles, overview, customers, analytics, programme save and validation, reversal and audit log, staff invites, subscription availability and simulated checkout, onboarding to the poster, practice codes, safe `next`, PWA manifest and service worker.
- **Secrets and isolation:** no keys or secrets; backend function names appear only in the service layer.

## Configuration

| File | What |
|---|---|
| `config/site.js` | Site-wide. `registeredUsers.count` and `asOf` (both `null`, so no figure is shown). `features.businessLinks` (`false`). |
| `business/assets/config.js` | Contact email, product stages, prices, enquiry backend and consent wording, portal flags. |

**Registered users.** A figure appears only when both `count` and `asOf` are set. It reads "N registered Cupd. users as of Month YYYY", never active users or customers.

## Hosting

**GitHub Pages is fine for this prototype, but not for commercial launch.** GitHub's Pages terms say:

> Pages is "not intended for or allowed to be used as a free web-hosting service to run your online business, e-commerce site, or any other website that is primarily directed at either facilitating commercial transactions or providing commercial software as a service (SaaS)."

They also say it "shouldn't be used for sensitive transactions like sending passwords or credit card numbers."

- Marketing pages and enquiry forms are borderline.
- A business sign-in, subscription billing and the existing `/shop/` are squarely what the terms exclude.

**Recommendation: Cloudflare Pages, Free plan, when commercial features go live.** Don't migrate yet.

| | Cloudflare Pages (Free) | Vercel (Hobby) | Netlify (Free) |
|---|---|---|---|
| Commercial use | No ban in the Self-Serve Subscription Agreement (Sept 2025) | No explicit ban found in the pages read; Pro $20/month | No ban found in the Terms of Use; Personal $9/month |
| Static traffic | Unlimited requests and bandwidth | Limited, and Hobby can't buy overage | 300 credits/month |
| Builds | 500/month (none needed: no build step) | n/a | n/a |
| Card data | §2.2.1(h): no collecting card data on Free. Stripe-hosted Checkout keeps card data off the site; confirm with Cloudflare. | | |

Why Cloudflare Pages:

- It's £0 for this site.
- It serves the same static files with no build step, and the custom domain moves over with a DNS change.
- If server code is ever needed, Workers Free gives 100,000 requests a day. Workers Paid is $5/month and only needed beyond that.

The governing agreements for Vercel and Netlify weren't read in full, so treat those columns as indicative.

## Costs

| Item | Ongoing cost |
|---|---|
| Static pages: GitHub Pages now, Cloudflare Pages Free at launch | £0 |
| `business_enquiries` in a Supabase project (free dev project now; existing project later) | £0 at this scale |
| Spam protection (Cloudflare Turnstile) | £0 |
| Enquiry notification email (existing Resend account) | £0 within the free allowance |
| Auth (existing Supabase Auth) | £0 extra |
| Stripe, when billing goes live | No monthly fee. Card fees plus Stripe Billing's percentage, roughly 40–65p per monthly payment at £9.99–£19.99. Check current UK pricing. |
| Cloudflare Workers Paid | $5/month, only if server code ever exceeds the free tier |

Prototype total: **£0.** At launch: **£0 fixed**, plus Stripe's per-payment fees.

## Before launch

Approvals:

- [ ] Product stages: which badges change, and when
- [ ] Final pricing: founding offer terms, VAT, and whether advertising packages are confirmed
- [ ] Advertising policy: what's accepted, labelling, and how reporting will work
- [ ] Copy review across all seven pages
- [ ] Privacy policy (business enquiries and accounts) and business terms (subscriptions, advertising)
- [ ] Purchase channel and app-store policy (see "Account and billing"). Website Stripe billing is preferred but not approved for production.
- [ ] Partner Plus: price and features, and when it goes on sale
- [ ] Hosting move, if commercial features go live (see above)

Switch-on steps, in order:

1. Turn enquiries on (dev project first), then remove `noindex` from the form pages
2. Remove `noindex` from the other marketing pages
3. Set `features.businessLinks: true`
4. Later: auth and billing in Stripe test mode, then live only after approval
