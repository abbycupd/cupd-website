# Cupd. Business: audit and plan

4 December 2026 · website repo `cupd-website`, branch `feature/business-prototype` · nothing here is committed, deployed or applied to any database.

> **Update (4 Dec, after the app session replied):**
> - There is no `cupd-dev`. Development uses the **existing production project**, isolated by `cupd_feature_flags` (off/allowlist/on), `cupd_test_accounts` and `businesses.is_test`. Every business function first calls `cupd_require_feature('business_loyalty')` and refuses everyone else with `feature_unavailable`, and the website's fixtures model that error. Nothing touches claimed cafés or real users. Current count as of 6 December 2026 is 15 claimed cafés.
> - The app's migrations 10–18 are mid-revision and uncommitted, so function signatures are **provisional** until its tests pass again.
> - The app session agreed gaps 1–5 and 7, pending your approval:
>   - an 8-digit manual code (Wallet codes excluded, with a tighter failed-guess limit)
>   - `business_loyalty_members` and `business_member_history` (owners and managers only)
>   - new `business_ledger` and `business_audit_entries` functions
>   - additive analytics keys
>   - "my café claims"
> - Its answers on the rest:
>   - "Eligible purchases" is fine as a text field. Per-location programmes are deferred: a programme covers every entitled location until you ask otherwise.
>   - Test transactions use an `is_test` business plus a test customer account, not a fake customer.
>   - The countertop join-QR link format is to be proposed jointly, because it needs this website's `apple-app-site-association`.
> - The app session also recommends business features on the **web only** (dropping its in-app scanner), which affects decision 4. It agrees branded passes stay `coming_soon`.

This plan covers the website's side of Cupd. Business: the public site for `business.cupd.co.uk`, the owner dashboard, the mobile staff scanner and the installable web app. The app repo (`cupd`, branch `feature/business-loyalty`) owns the backend, the consumer app and Apple Wallet. Everything below was checked against that branch's `docs/business-loyalty/*.md` and `supabase/sql/business-loyalty/10–18`, which I only read.

---

## 1. What already exists

### On this website (commit `ce4d5b7`, plus uncommitted Wallet copy)

| Area | State |
|---|---|
| **Public pages** | `/business/` landing, `/loyalty/`, `/advertise/`, `/offers/`, `/insights/`, `/partners/`, `/apply/`. Plain HTML/CSS/JS, no build step, strict CSP, all `noindex`. |
| **Navigation** | Shared nav and footer across 7 marketing pages. Homepage "for businesses" links are hidden behind `config/site.js`. |
| **Pricing catalogue** | `business/assets/config.js` mirrors the app's `commercial_plans` exactly: Free, Founding Partner (`invite_only`, 30-day trial, 12 months at £9.99, 20 locations programme-wide), Standard £19.99, Partner Plus `coming_soon` £39.99. Pages render prices from it, and a test checks that static text matches. |
| **Founding availability** | The billing mock mirrors `commercial_plan_availability(code, quantity)` and refuses unless there's room for every location. Tested for full and open. The real atomic reservation (`commercial_reserve_plan_places`) is in the app's `11` file. |
| **Checkout prototype** | `/billing/` with mock Stripe Checkout and Portal dialogs, 9 subscription scenarios, owner-only billing. Nothing is charged and no Stripe code is loaded. |
| **Dashboard components** | `/account/` and `/billing/` only: business, role, locations, plan card, invoices. No overview, programme, customers, analytics, transactions or staff screens. |
| **Charts** | A small dependency-free bar and horizontal-bar renderer that draws from a data table, with a "view as table" toggle (Insights page). |
| **Authentication** | **Mock only.** Any email and password works and is kept in `sessionStorage`. There's no Supabase Auth on the business pages yet. The shop admin (your uncommitted work) has a working pattern to follow: `supabase.createClient` with password plus TOTP. |
| **Enquiries** | One form for 5 enquiry types, mock backend on localhost only, and a draft `business_enquiries` SQL (not applied). |
| **Design tokens** | `/styles.css` (cream `#F5F1E8`, ink `#111`, muted, line, Courier New, lowercase full-stop headings) plus `business/assets/business.css` (oat, sand, crema, stage badges, plans, phone and pass mock-ups). |
| **Tests** | 27 Playwright tests: every route at 390px and 1440px, CSP, `noindex`, overflow, prices against config, enquiry rules, portal scenarios, the hidden homepage links. A screenshot script writes to `~/cupd-review/business/<date>/`. |
| **Mobile** | All pages are checked at 390px with no horizontal overflow. The portal pages are usable but basic. |

### In the app repo (designed and tested on a throwaway local database only; not applied anywhere)

- **Foundation:** businesses, locations, members (owner/manager/barista, optional location scope), table-driven permissions, an append-only audit log, and rate limits.
- **Catalogue and subscriptions:** as above, with providers `manual`/`stripe`/`apple`/`google`. Entitlements come from the plan only.
- **Loyalty:**
  - Programmes, rewards, cards (one balance per customer per café) and an append-only ledger.
  - 60-second single-use app codes `CUPD:L1:<64 hex>` and static Wallet codes `CUPD:P1:<pass>:<mac>`.
  - `loyalty_scan`, `loyalty_add_stamps`, `loyalty_redeem_reward` and `loyalty_reverse_entry`, all idempotent and race-tested.
- **Management:** `get_my_businesses`, `loyalty_save_program`/`_reward`, the invite, update, revoke and list member functions, `business_recent_activity`, `business_loyalty_stats`, and branding with a storage bucket.
- **Wallet:**
  - One universal pass per customer (`loyalty_members.member_number`, e.g. `CP-7K3P-9QX2`, which is display only and not a credential).
  - Optional branded passes (Partner Plus) that point at the same card.
  - A Wallet pass scan can **stamp only**: `can_redeem` is false unless the café opts in, so redeeming needs the customer's live app code.
- **Privacy:** a business sees a customer only after that customer shows their code there. Baristas get no bulk customer access, and analytics are aggregate.

---

## 2. What can be reused

- **The whole loyalty backend.** The website calls the same functions with the signed-in user's session, so there's no second backend and no new tables from this repo.
- **The catalogue config, availability logic, checkout prototype and plan scenarios.** These carry into the dashboard's Subscription section unchanged.
- **The design system, nav, footer and page patterns.** That includes stage badges, plans, rate tables, FAQ, the pass and scanner illustration, and the chart renderer.
- **The test harness and screenshot script.**
- **The enquiry form.** It becomes "register your interest".
- **The shop admin's Supabase Auth pattern** (when connecting). The business pages will vendor their own copy rather than depend on `shop/`, which is uncommitted.

---

## 3. What needs to be built

| # | Piece | Size |
|---|---|---|
| A | **Service layer** (`CupdBusinessApi`): one interface whose method names match the app's functions. Two implementations: **dev fixtures** (localhost only, labelled) and **Supabase** (`rpc` calls, prepared but switched off). | M |
| B | **Dev fixtures:** 3 fictional cafés with different thresholds, one fictional customer, and one dev QR identifier that resolves to three independent balances. Fixture codes use a `CUPD:DEV:` prefix the real backend rejects. | S |
| C | **Staff scanner** `/scan/`: camera, decoding, permission states, manual entry, location choice, balance, stamp, redeem, confirmation, next customer, duplicate protection. | L |
| D | **Owner dashboard** `/app/`: overview, programme (with an in-app preview), customers, analytics, transactions (with reversal and audit), staff, subscription. Role-aware navigation. | L |
| E | **Installable web app:** manifest, icons, standalone mode, safe areas, theme, offline page, and a service worker that caches only the app shell. | S |
| F | **Public site rework:** "Your loyalty scheme. Our coffee community.", how it works, features, the Wallet explainer and preview, insights, pricing, founding programme, FAQ, login, register interest. | M |
| G | **Founding Partner onboarding** `/app/onboarding/`: a 10-step checklist driven by real state. | M |
| H | **Real authentication** (Supabase Auth, existing Cupd accounts) behind the service layer. Switched on only when the dev backend is ready. | S |
| I | **Tests:** camera (fake video stream with a real QR), scanner states, roles, location switching, cross-café isolation, subscription gating, plus the existing suite. | M |

---

## 4. Proposed page and route structure

Locally everything stays under `/business/`. At `business.cupd.co.uk` the same folder becomes the site root, which is a mechanical step at deployment (see decision 1).

```
PUBLIC (indexable after launch)              APP (signed in, noindex, never cached with data)
/                 home: proposition          /login/            Cupd account sign-in
/how-it-works/    claim → set up → scan      /scan/             staff scanner (PWA start page)
/loyalty/         digital loyalty features   /app/              overview
/wallet/          universal pass + Wallet    /app/programme/    programme, rewards, brand, preview
/insights/        customer insights          /app/customers/    members, search, eligibility
/pricing/         plans + founding offer     /app/analytics/    growth, stamps, redemptions, locations
/founding-partners/  programme, 20 places    /app/transactions/ ledger, reversal, audit
/faq/                                        /app/staff/        invite, locations, roles, revoke
/register-interest/  (today's /apply/)       /app/subscription/ plan, trial, renewal, billing
                                             /app/onboarding/   founding partner checklist
Kept, de-emphasised (decision 3): /advertise/ /offers/ /partners/
Retired: /account/ and /billing/, folded into /app/ and /app/subscription/
```

**Who sees what** (from `business_role_permissions`):

| Role | Sees |
|---|---|
| **Barista** | `/scan/` only, plus "today at my location" |
| **Manager** | Scanner, overview, customers, analytics, transactions and staff, for their locations |
| **Owner** | Everything, including programme, brand and subscription |

---

## 5. Backend API contract

The website will call these existing functions as the signed-in user. "Gap" means there is no backend support today. I'm asking the app session to add those; the website won't.

| Need | Function (app repo) | Status |
|---|---|---|
| Sign-in | Supabase Auth, same project and accounts | exists. **Needs** `business.cupd.co.uk` added to Auth redirect URLs (a project setting: your approval) |
| My businesses, role, locations, entitlements | `get_my_businesses()` | exists |
| Resolve a QR (app or Wallet), open a session, show the balance at *this* café | `loyalty_scan(code, location)` → `{session_id, source, can_redeem, customer, card{balance, stamps_required}, stamps_allowed_now, cooldown_seconds_remaining, rewards[]}` | exists |
| Award stamps | `loyalty_add_stamps(session, n, idempotency_key)` | exists |
| Redeem | `loyalty_redeem_reward(session, reward, key)` (needs the app code unless the café opts in) | exists |
| Reverse | `loyalty_reverse_entry(entry, reason, key)` | exists |
| Programme and rewards | `loyalty_save_program(...)`, `loyalty_save_reward(...)` | exists. **Gap:** "eligible purchases" text and **participating locations** per programme |
| Brand (logo, colours) | `business_save_brand`, `business_get_brand`, bucket `business-brand` | exists |
| Staff | `business_invite_member`, `_update_member`, `_revoke_member`, `_list_members` | exists |
| Activity | `business_recent_activity(business, limit)` | exists. **Gap:** location, filters, paging and date range for a full transaction history |
| Analytics | `business_loyalty_stats(business, location, from, to)` | exists. **Gap:** new members per day, outstanding rewards, conversion rate |
| Customers list | — | **Gap:** owner/manager-only `business_loyalty_members(business, location, search, filter, cursor)` returning display name, username, balance, last visit, reward eligible. Barista: none. |
| One customer's activity at this business | `get_my_loyalty_history` is customer-side only | **Gap:** owner/manager `business_member_history(business, card)` |
| **Manual entry fallback** | `member_number` is deliberately not a credential | **Gap:** a short one-time numeric code shown under the customer's in-app QR (for example 8 digits, 60 s, same token), accepted by `loyalty_scan` |
| Plan availability | `commercial_plan_availability(code, qty)`; reserve and release (service role) | exists |
| Subscription and billing history | `business_subscriptions` via `get_my_businesses`; invoices via a future Stripe Edge Function | partly exists |
| Onboarding: my claimed cafés, verification state | v0 `cafe_claims` + `admin_create_business` (manual approval) | **Gap:** a read-only "my claims" function for the owner |
| Test transaction during onboarding | the scanner refuses your own code | **Gap:** a per-business test customer whose entries are flagged and excluded from analytics |
| Countertop enrolment QR | — | **Gap:** the app's deep-link URL format for "join this café's programme" |

**Errors.** Business refusals come back as `{ok:false, code}`. The scanner maps each code to plain words, for example:

| Code | Shown as |
|---|---|
| `code_expired` | "Ask the customer to refresh their code." |
| `cooldown_active` | "Already stamped — try again in N min." |
| `needs_app_code` | "To redeem, scan the code in the customer's Cupd. app." |
| `not_entitled` | "Loyalty isn't active for this location." |

---

## 6. Proposed dashboard designs

The same quiet editorial style as the site: cream, ink lines, Courier, numbers large and labels small. No cards with heavy rounding, no gradients. A left rail on desktop and a bottom bar on phones. Every screen shows "development data" while fixtures are in use.

```
┌ Cupd. Business ─ Example Roasters ▾ ─ all locations ▾ ──────────── owner · sign out ┐
│ overview   │ 1,284 members   +42 new   412 stamps   29 redeemed   57 rewards waiting│
│ programme  │ 138 returning loyalty customers (recorded visits, not total footfall)    │
│ customers  │ ───────────────────────────────────────────────────────────────────────│
│ analytics  │ stamps, last 28 days  ▁▂▃▅▆▇▅▃ …   │ recent activity                    │
│ transact.  │                                     │ +1 stamp · Sam · High St · 2 min   │
│ staff      │ programme: 8 stamps → any drink     │ redeemed · Jo · Quay St · 14 min   │
│ subscript. │ status: active · Founding Partner   │                                    │
│ scanner ↗  │                                     │                                    │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

| Screen | What's on it |
|---|---|
| **Programme** | Form on the left, live preview on the right: the café's card as it appears in the Cupd. app, with stamps, reward and brand colours. Includes name, stamps required, reward(s), eligible purchases, terms, participating locations, logo and colours (with a contrast check), and availability (active, paused). |
| **Customers** | Count, returning count, a searchable table (name, balance, last visit, "reward ready"), filters (reward ready, new, lapsed), and a per-customer activity drawer. Owners and managers only, at this business only. |
| **Analytics** | Membership growth, stamps over time, redemptions, repeat loyalty visits, reward conversion, and a location comparison table. Every chart has a "view as table" toggle, and the copy says "recorded loyalty visits" everywhere. |
| **Transactions** | Filterable ledger: type, staff, location, time, status (normal or reversed). "Reverse" opens a reason dialog. An audit tab lists configuration, staff and reversal events. |
| **Staff** | Members table with role and location scope, invite by email, change role or location, revoke. The owner can't be revoked, and managers can't promote. |
| **Subscription** | Today's `/billing/` moved in, with plan, trial, renewal, locations covered, invoices and manage. Partner Plus is shown as coming soon with no button. |

---

## 7. Mobile scanner implementation

**Goal: two taps from customer to stamp.** One page, full-height, thumb-reach controls, works one-handed.

```
┌ your café. · High St ▾ ─────────── ● online ┐
│                                              │
│            [ live camera, rear ]             │
│              ┌──────────────┐                │
│              │   QR frame   │                │
│              └──────────────┘                │
│   point at the customer's Cupd. code         │
│                                              │
│  type a code instead            torch        │
└──────────────────────────────────────────────┘
          ↓ code read (scanning pauses)
┌ Alex R. · new member ─────────── 7 of 8 ●●●●●●●○ ┐
│ reward ready? no · 1 to go                        │
│  [  add 1 stamp  ]     redeem (needs app code)    │
│ cancel                                            │
└───────────────────────────────────────────────────┘
          ↓ server confirms
┌ ✓ stamp added · 8 of 8 · reward ready ── scan next ┐
```

| Part | Approach |
|---|---|
| **Camera** | `getUserMedia({video:{facingMode:{ideal:'environment'}}})` with `playsinline muted` video, which iOS Safari needs. HTTPS is required (localhost is fine for development). Torch only where the browser supports it (Android Chrome). Optional Wake Lock while open. |
| **Decoding** | The native `BarcodeDetector` where it exists (Chrome on Android). Otherwise **jsQR** (Apache-2.0), vendored as a static file and run in a Web Worker on a downscaled frame about 6 times a second. iOS Safari has no `BarcodeDetector`, so jsQR is the Safari path. CSP stays `'self'` only. |
| **Permissions** | An explanation before the browser prompt. A "camera blocked" state with steps for Safari and Chrome. Manual entry is always available. A message if there's no camera or the page isn't on HTTPS. |
| **Rules** | A detected code is **never** stamped automatically: it only calls `loyalty_scan`, which shows the balance. Stamping and redeeming each need a tap. |
| **Duplicate protection** | Client: ignore the same code for 5 s, disable buttons in flight, one idempotency key per action reused on retry. Server: single-use app codes, one action per session, cooldown and daily cap. |
| **Cross-café** | Every call passes the selected location. The server returns only that café's card, and the page never asks for or shows other balances. |
| **Offline** | The scanner shell loads offline, but scanning says "you're offline. stamps can't be added until you're back online." No queued transactions, and no customer data stored. |
| **Location** | Multi-location staff pick a location once, remembered per device (just the location id). Single-location staff skip this. |

---

## 8. Development and testing plan

**Order of work:**

1. Service layer and fixtures.
2. Scanner.
3. Web app shell (manifest, service worker, icons).
4. Dashboard: overview, programme, transactions, staff, customers, analytics, subscription.
5. Public site rework.
6. Onboarding.
7. Real auth and Supabase, once the app's migrations are applied to the production project behind the `business_loyalty` feature flag (your approval) and the gaps in §5 are built. Testing then uses allowlisted test accounts and `is_test` businesses only.

**Automated (Playwright, local):**

- **Scanner:**
  - A fake camera feeding a real QR image.
  - Permission granted, denied and no-camera states.
  - Manual entry, duplicate scans, cooldown, `needs_app_code`, and reward ready, redeem and confirmation.
  - Offline, and location switching.
- **Fixtures:** one dev QR resolves to three different balances at three cafés, and the page never shows another café's balance.
- **Roles:** owner, manager and barista navigation. A barista can't open owner pages, and a manager is limited to their locations.
- **Subscription gating:** no loyalty actions when not entitled, and Partner Plus never purchasable.
- **Auth failures:** wrong password, expired session, revoked member mid-session.
- **Regression:** the existing 27 tests, the homepage, and a check that the shop and Objects files are untouched.
- **Layout:** 390px and 1440px for every page.

**Manual, on real devices (yours):**

- iPhone Safari and Android Chrome, on HTTPS:
  - camera prompt
  - decoding speed in café lighting
  - Wallet pass brightness and glare
  - add to home screen
  - standalone mode and safe areas
- For HTTPS on a phone without deploying, I'd use a locally trusted certificate (`mkcert`, free) on your Wi-Fi. A public tunnel would count as publishing, so it needs your OK.

**Not claimable until the real backend is tested with test accounts behind the feature flag:**

- RLS
- permissions
- single-use codes
- rate limits
- cross-café isolation at the database level

The fixtures imitate these rules, but they don't prove them.

---

## Decisions needed

1. **`business.cupd.co.uk` hosting.** GitHub Pages serves one custom domain per repo, and its terms exclude SaaS. A signed-in dashboard counts as SaaS, so the earlier recommendation (Cloudflare Pages, free) now applies to the business subdomain. I'll keep building under `/business/` locally and make the move a scripted step later. Adding the subdomain also needs a DNS record and a Supabase Auth redirect URL.
2. **Café-branded passes.** Your new brief says "do not create a separate Apple Wallet pass per café". The 3 December decisions, the Partner Plus copy and the app's schema all include optional café-branded passes, which point at the same card. Should branded passes be dropped, or kept as a later Partner Plus option? The site currently shows them as "planned · Partner Plus".
3. **Advertising, Offers and Partners pages.** The new structure focuses on loyalty. I suggest keeping them but moving them to the footer.
4. **Two scanners.** The app plans a scanner in business mode, and this brief makes the web scanner the priority. Both call the same functions, so they can coexist. Should the app session still build its own?
5. **Supabase project.** Settled since this was written: there's no `cupd-dev`. Everything uses the existing production project, isolated by server feature flags, test accounts and `is_test` businesses. The only remaining question is the website's draft `business_enquiries` table: would you want it in the production project, behind approval, or should enquiries stay mock-only for now?
