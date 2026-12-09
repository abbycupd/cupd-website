# Café management: what the website needs from the shared backend

For: the app agent preparing the shared integration contract.
From: the website branch `feature/cafe-management` (not pushed). All of this runs today on fictional fixtures in `business/assets/service/fixtures.js`. The website hasn't created or changed any table, function, policy, auth setting or Stripe object.

**Ground rules**

- Same production Supabase project. No new project.
- No service-role key, Stripe secret or webhook secret in the browser.
- RLS stays on.
- Rate limits stay.

## 1. How the website calls the backend

Every page goes through one service object (`business/assets/service/service.js`). Each operation returns either `{ ok: true, ... }` or `{ ok: false, code }`, and the codes map to plain-English messages in `service.js` `MESSAGES`.

The Supabase adapter (`supabase-adapter.js`) maps operations to RPCs by name. The adapter already maps these:

- signIn, signOut, session, me
- programme, saveProgramme, saveBrand, joinCode, regenerateJoinCode
- ledger, recentActivity, auditEntries, stats, customers, customerHistory
- addStamps, completeApproval, setWalletApproval, redemptionReports, issuePracticeCode, resetPracticeCard
- updateMember, revokeMember, myClaims, onboarding, saveOnboarding

**Operations that exist only in fixtures and need a contract.** Shapes are taken from the fixtures; names are suggestions.

| Operation | Purpose | Suggested backend | Who may call |
|---|---|---|---|
| `searchCafes(q)` | Find a café to claim. Returns `results[]`: id, name, address, claimed, my_claim, cupds | `search_cafes_for_claim(q)` RPC: SECURITY DEFINER, works for anonymous users, returns public fields only, limit 8, minimum 2 characters, rate-limited | anyone |
| `cafe(id)` | Load the preselected café from an outreach link `?cafe=` | same RPC by id | anyone |
| `signUp(name, email, password)` | Create a Cupd. account during a claim | Supabase Auth `signUp`, with the same confirmation email flow as the app | anyone |
| `submitClaim({cafe_id, business_name, business_email, role, phone, evidence, note, confirm})` | Send a claim | insert into `cafe_claims` (the existing RLS allows inserting your own pending claim). Needs the new columns or a JSON `details` column | signed in |
| `myClaims()` | Claim status list. After approval it adds `business_id` and `location_id` | `get_my_cafe_claims` (exists) plus the business and location ids | signed in |
| `profile(locationId)` | Published, draft, pending_photos, saved_at, published_at, preview_seen, stats, features | new tables, see §2 | owner, manager |
| `saveProfile(locationId, draft)` | Save the private draft (validated server-side, see §2) | RPC | owner, manager (scoped) |
| `publishProfile(locationId)` | Draft becomes published. New photos go to review | RPC | owner, manager (scoped) |
| `discardProfileDraft`, `markPreviewSeen` | — | RPC | owner, manager |
| `checklist(businessId)` | Per-location set-up steps: `{id, done, draft_only}` for story, cover, menu, hours, links, team, preview | RPC, or work it out in the client from `profile` and `staff` | owner, manager |
| `insights(locationId)` | 28-day cupds, people, new people, rating, ratings split, want-to-try, weekly series, top drinks. **Counts under 5 come back as the threshold, never exact** | RPC over cupd posts at that café, aggregate only | owner, manager |
| `billing(businessId)` | Per-location Treats status, current period end, cancel_at_period_end, open checkout, invoices, card summary | RPC reading `business_subscriptions` (per location) | owner only |
| `createCheckout(locationId)` | Returns `{url}` for Stripe Checkout | Edge Function (see STRIPE.md) | owner only |
| `checkoutStatus(sessionId)` | `open`, `complete`, `active` or `expired`. "Active" only after the webhook has been applied | RPC reading a checkout table | owner only |
| `setCancel(locationId, bool)` | Cancel or resume at period end | Edge Function calling Stripe | owner only |
| `openPortal(businessId)` | Stripe Customer Portal URL | Edge Function | owner only |

Preview-only operations, never built for production: `checkoutSession`, `payCheckout` and `updateCard` stand in for Stripe's hosted pages, and `S.dev.*` simulates webhooks and approvals.

## 2. Profile data (new shared structures; the app agent leads)

`cafes` has no fields for story, menu, photos, hours or links. The website needs, per location (`business_locations` → `cafe_id`):

- **published** and **draft** copies, each with these fields:
  - `tagline` (80 characters maximum)
  - `story` (1500)
  - `cover` (photo ref)
  - `photos` (up to 12; the app shows 6)
  - `menu`: up to 12 sections. Each section has a name (40) and up to 40 items. Each item has a name (60), `price_minor` (an integer, 0 to 100000, in pence), a note (120) and `tags` from v, vg, gf
  - `hours`: mon to sun, each up to 3 `[open, close]` pairs in `HH:MM` with open before close
  - `hours_note` (120) and `hours_confirmed` (true or false)
  - `links`: website (must be https), instagram (`[A-Za-z0-9._]{1,30}`), tiktok (`{2,24}`), phone (`+?[0-9 ()-]{6,20}`), email
  - `features`: from a fixed list, ideally a table so the app and the web share it
- `saved_at`, `published_at`, `preview_seen`
- **photo moderation**: new uploads go into storage (a private bucket) and wait as `pending` until a Cupd admin approves them. Only approved photos appear in the published profile. Sample photos are exempt (preview only).
- **stats** (read-only): avg rating, cupds, people. The same numbers the app shows on the café page.

Draft and published both need validation in the RPC; the client validation is only for convenience. The app must read **published** only.

Open question for the app agent: one table with `published jsonb` and `draft jsonb`, or normalised `cafe_menu_sections` and `cafe_hours`? Either works for the website, provided the shape above comes back.

## 3. Plans, entitlements and roles

- **Catalogue**: `commercial_plans` becomes `free` (café management, always on once a claim is approved) and `treats` (£19.99 per location per month). Remove `standard_partner`, `founding_partner` and `partner_plus`, and `commercial_plan_reservations` with them.
- **Per location**: `business_subscriptions` changes from per-business with `quantity` to one row per `location_id`, unique on the live state (`trialing`, `active`, `past_due`), so a location can't end up with two subscriptions.
- **Entitlements**: a separate `cafe_management` entitlement that is granted on claim approval and never touched by billing. `treats` entitlement per location comes from subscription status (active, trialing, or past_due within grace).
- **Feature flags**: keep `cupd_feature_flags` and test accounts. Add a `cafe_management_web` flag so the dashboard can be switched on for test accounts first.
- **Roles**: the codes stay (`owner`, `manager`, `barista`). The website only changes their labels to Owner, Editor and Treats Staff. Permission changes needed in `business_role_permissions`:
  - `manager` gains `profile` and `insights`, and loses `staff` (team management) and `subscription`
  - `owner` gains `profile` and `insights`
  - `barista` is unchanged: `scan` and `ledger.reverse.own`
  - location-scoped members (`location_id` set) can only touch their own location's profile

## 4. Claim → business bridge

When an admin approves a `cafe_claims` row, one transaction should:

1. create or attach `businesses`
2. create `business_locations` with that `cafe_id`
3. add the claimant to `business_members` as `owner`
4. create a blank profile row
5. set `cafes.claimed = true` and `owner_user_id`

`admin_import_v0_cafe` may already cover part of this.

Already-claimed cafés and a second pending claim by the same user must be refused. The fixtures use the codes `already_claimed` and `claim_exists`.

## 5. Team invites

`business_invite_member(p_business_id, p_username, p_role, p_location_id)` invites by username. The website's Team page asks for an **email**, because a café owner is unlikely to know a barista's Cupd username. Two things are needed:

- invite by email, for someone who already has an account
- for someone without an account: a pending invite that's claimed on sign-up, plus an email (needs your approval before any real email is sent)

## 6. Auth on the web

The web login uses the same Supabase Auth as the app. Email and password work today. Before Apple and Google can be offered on the web, they need production Auth settings (redirect URLs, the Apple Services ID and the Google web client). Those need the user's approval, and the login page currently says "isn't available on the web yet". Username login could reuse `resolve-login` if wanted.

## 7. What the website will do once the contract lands

- Point the adapter at the agreed RPCs and functions. The operation names above stay, so pages don't change.
- Turn on `billing.checkoutEnabled` only after the user approves live Stripe. Until then, test mode only.
- Remove fixtures from public pages unless the public demo is approved (decision 8 in README.md).
