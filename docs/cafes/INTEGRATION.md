# Café management: website integration with contract v2.6.0

For: the app agent (contract owner) and whoever connects the website.
Contract: `/Users/abby/cupd-cafe-management/docs/business-loyalty/api-contract-v2.md` on the app repo's `feature/cafe-management` branch (canonical), v2.5.2 at `891efc4`. The copy in `/Users/abby/cupd` is superseded.
Website branch: `feature/cafe-management` in `~/cupd-cafes`, pushed to GitHub (not merged to main). Everything runs today on fictional fixtures. The website hasn't created or changed any table, function, policy, auth setting or Stripe object.

**Ground rules**

- Same production Supabase project. No new project.
- Public anon key only in the browser. No service-role key, Stripe secret or webhook secret.
- RLS stays on. Rate limits stay.
- Connecting, the Auth redirect URLs and live payments each need Abby's approval, preview branch first.

## 1. How the website calls the backend

Every page goes through one service object (`business/assets/service/service.js`). Each operation returns `{ ok: true, … }` or `{ ok: false, code }`, and the codes map to plain-English messages in `service.js` `MESSAGES`.

Two backends sit behind it, with the same operation names and response shapes:

- `fixtures.js`: the in-browser preview, used only on development hosts and in `?demo=1`
- `supabase-adapter.js`: the real backend. Prepared and switched off. It is the only file that knows function names.

## 2. Operation → contract mapping (`supabase-adapter.js`)

| Area | Website operation | Contract |
|---|---|---|
| Memberships | `me` | `get_my_cafe_memberships()` + `auth.getUser()` |
| | `features` | `get_my_features()` |
| Team (§5) | `teamList` | `business_list_team` (the page marks your own `member_id` for "Leave") |
| | `inviteByEmail`, `resendInvitation`, `revokeInvitation` | `business_invite_by_email`, `business_resend_invitation`, `business_revoke_invitation` |
| | `setMemberRole`, `removeMember` | `business_set_member_role`, `business_remove_member` |
| | `invitationPreview`, `invitationAccept`, `invitationDecline` | `invitation_preview`, `invitation_accept`, `invitation_decline` (token from `sessionStorage` `cupd.invite_token`) |
| | `invitationAcceptMine`, `invitationDeclineMine` | `invitation_accept_mine`, `invitation_decline_mine` |
| Claims (§6) | `cafeSearch`, `submitClaim`, `myClaims` | `cafe_search`, `submit_cafe_claim`, `get_my_cafe_claims` |
| Profile (§7) | `profileGet`, `profileSave`, `profileHistory` | `cafe_profile_get`, `cafe_profile_save`, `cafe_profile_history` |
| Media (§8) | `mediaBegin` → `mediaUpload` → `mediaFinish` | `cafe_media_begin_upload` → `storage.from('cafe-media').upload(path, blob, {upsert:false})` → `cafe_media_finish` |
| | `mediaUpdate`, `mediaRemove` | `cafe_media_update`, `cafe_media_remove` |
| Public profile (§9) | `cafePublicProfile` | `get_cafe_public_profile` |
| Insights (§9a) | `cafeInsights` | `cafe_insights` (dates as `YYYY-MM-DD`, Europe/London) |
| Treats (§11) | `treatsPlan` | `get_treats_plan()`; falls back to the configured price while the catalogue flag is off |
| | `treatsStatus` | `business_treats_status` |
| | `treatsCheckout`, `treatsPortal` | Edge Functions `treats-checkout`, `treats-portal` with `{ business_id }`. The page only follows a `https://checkout.stripe.com/` or `https://billing.stripe.com/` URL |
| | `treatsSummary`, `customerHistory` | `business_treats_summary`, `business_member_history` (by `p_card_ref`) |
| Counter (§11.4) | `scan`, `addStamps`, `redeem`, `reverse`, approvals, practice codes, `regenerateJoinCode` | unchanged v1 names |
| | `ledger`, `recentActivity`, `auditEntries`, `stats`, `redemptionReports` | unchanged names; `card_ref` and `staff {user_id, username}` instead of customer fields |
| Accounts (§2, §15) | `signIn`, `signUp`, `requestPasswordReset`, `updatePassword`, `session`, `signOut` | Supabase Auth. `emailRedirectTo` is `/cafes/confirm/`; `redirectTo` is `/cafes/reset/`. The return path is never in the email link |

Preview-only, never called on the real backend: `checkoutSession`, `payCheckout`, `portalSetCancel`, `portalUpdateCard` (they stand in for Stripe's hosted pages) and everything under `S.dev` (simulated webhooks, approvals, emails). With the adapter they return `not_configured`.

The test suite checks that the adapter has a mapping for every fixture operation, declares contract 2.5.0, holds no keys, and no longer uses v1-only names (`business_loyalty_members`, `business_invite_member`, `p_card_id`).

## 3. Return paths and the invite token (§15)

- `business/assets/next.js` (`CupdNext`) keeps the return path in `sessionStorage` `cupd.next`. It accepts only paths that start with `/cafes/claim/`, `/cafes/invite/` or `/business/app/`, match the contract pattern on the raw string, and contain no `//`, `\`, `@`, `:`, `%` or dot segments. Anything else goes to `/business/app/`. There is no `?next=` parameter anywhere.
- `/cafes/invite/` runs a blocking script in `<head>` that moves `#t=` into `sessionStorage` and removes it with `history.replaceState` before any other script or request. The token is deleted after accept, decline or `invalid_or_expired`.
- Different device: no stored return path, so after sign-in My cafés lists pending invitations and claims.

## 4. CSP

Every private page currently allows `connect-src 'self'` only. There are no `*.supabase.co` wildcards (a test enforces this). To connect, after approval:

1. Vendor `@supabase/supabase-js` v2 under `business/assets/vendor/` (no CDN; `script-src 'self'`).
2. Set `service.backend = 'supabase'` and `service.supabase = { url, anonKey }` in `business/assets/config.js`.
3. On the private pages, change `connect-src 'self'` to `connect-src 'self' https://<ref>.supabase.co`, and add `https://<ref>.supabase.co https://lh3.googleusercontent.com` to `img-src`. No `wss`. Stripe needs no entry (top-level navigation).
4. Abby adds the two Auth redirect URLs (`/cafes/confirm/`, `/cafes/reset/`) on the preview branch first.

## 5. Contract v2.3.0 to v2.5.0: done in the adapter (10 Dec 2026)

All six answers from the app session are implemented in `supabase-adapter.js` (`CONTRACT = '2.5.2'`) and covered by `tests/business/adapter-contract.test.mjs`, which uses a fake supabase-js client.

| # | Change | How |
|---|---|---|
| 1 | Programme and join code | `business_get_treats_setup(p_business_id)`. `get_my_businesses` is never called. |
| 2 | Profile shape | `fields` (nulls dropped); `content_status` read as a map of hidden items only, including `media:<id>` |
| 3 | Stats | from `get_cafe_public_profile.community`. Suppressed values stay null. |
| 4 | Sign-up username | collected on the claim and invite pages, checked with `is_username_available` first, sent as `options.data.username` |
| 5 | Treats summary | Europe/London `YYYY-MM-DD`, inclusive, contract `progress_bands` |
| 6 | Edge Function errors | `await error.context.json()`; only Stripe URLs are followed |

Also done:

- claim evidence (begin → upload to `claim-evidence` → finish; list without URLs)
- `owner_limit` and `editor_limit` messages and seat counts

v2.5.0:

| Change | How |
|---|---|
| `submit_cafe_claim` returns `claim_id` | used directly; the read-back from `get_my_cafe_claims` stays only as a fallback |
| `claim_evidence_begin_upload(p_claim_id, p_mime, p_bytes, p_file_name)` | the file's name is sent (up to 200 characters) |
| `is_username_available` returns a boolean | already handled |
| `business_get_brand` / `business_save_brand` removed (D8) | card branding is gone from the Programme page, the fixtures and the service. The card preview shows the café name and the visible logo from `cafe_profile_get` media. |
| `business_ledger` takes `p_card_ref`, not `p_search` | upper case, leading `#` stripped, sent only if it is six letters or digits, else null. The search box takes a card reference only and says so. |
| `email_mismatch` (Hide My Email) | the invite page explains both fixes: ask the owner to invite the address in Cupd. settings, or change the account email (`auth.updateUser({ email }, { emailRedirectTo: /cafes/confirm/ })`), open Supabase's verification email, then accept. Nothing changes before verification. |

v2.5.1:

- Card references are six Crockford base32 characters and are shown with `#` (`#K7M2Q9`) on the ledger, reports and card history. The search check `/^[A-Z0-9]{6}$/` is a superset, and unknown references just return no rows.
- `cafe_media_finish` for a cover or logo retires the previous one on the server, and `cafe_media_remove` on an already-removed id returns `{ok:true}`. The fixtures behave the same way.
- Secure email change: Supabase asks both the current and the new address to confirm. `/cafes/confirm/` handles both links: the first comes back with Supabase's "…confirm link sent to the other email" message and shows "One more step"; the second brings `type=email_change` and the session. Expired links (`error_code`) show the expired message. The address bar is tidied only after supabase-js has read the link. For Hide My Email accounts the current-address email needs P3b.

`docs/cafes/rpc-calls.json` lists every call and parameter for the app session to diff against the SQL.

**Still open:** `business_loyalty_stats` stays (Treats bundle, owner only). It doesn't block free management.

The deployment order is in [LAUNCH-PLAN.md](LAUNCH-PLAN.md).

## 5b. Contract v2.6.0 and the production build (W-2, 14 Dec 2026)

- **Backend:** `config.js` `service.backend = 'supabase'` with the production project URL and the **publishable** key (`sb_publishable_…`, the same public key the app ships). No secret or service-role key is anywhere in the website.
- **Development hosts never reach production:** on localhost and private addresses `service.devHosts` (`'fixtures'`) wins, so previews and the browser tests stay on fictional data. A local test server may serve `devHosts: 'supabase'` with a LOCAL Supabase URL; that is never committed.
- **supabase-js 2.112.4** is vendored (`business/assets/vendor/supabase.js`) and loaded before the adapter on the 20 account pages. Their CSP names exactly `https://qptwehtgqjgxpsjtzdhf.supabase.co` in `connect-src` and `img-src`, with no wildcard.
- **Notices (v2.6.0):** `me` returns `notices` from `get_my_cafe_memberships`; the overview shows each one with "got it", which calls `business_notice_dismiss(p_notice_id)`.
- **Treats stays off:** the dashboard reads `get_my_features`. While `business_loyalty` is false, the Treats pages (programme, customers, transactions, analytics, billing) say "Treats is coming later" and make no Treats calls, the menu hides them, the Treats Staff role isn't offered, and `/business/scan/` goes back to the dashboard.
- **Apple and Google sign-in:** "Continue with Apple / Google" on `/business/login/`, `/cafes/claim/` and `/cafes/invite/` (`business/assets/oauth-buttons.js`, `signInWithProvider`). They use the same Supabase Auth providers as the app, so people get the same Cupd. account. Every provider sign-in returns to `/business/login/`, which then follows the stored return path (`CupdNext`). The invite page can't be the return address because its first script clears the URL hash. The buttons only show with the real backend and for the providers in `config.js` `service.oauth`.

Supabase Auth settings this needs (production, applied by Abby):

1. **Redirect URLs** (Authentication → URL Configuration → Redirect URLs): `https://cupd.co.uk/cafes/confirm/`, `https://cupd.co.uk/cafes/reset/` and `https://cupd.co.uk/business/login/`.
2. **Google:** nothing new. The app already signs in with Google through Supabase's web flow, so the provider and its web client already exist; the redirect URL above is all the website needs.
3. **Apple:** the app signs in natively (bundle ID). The website needs a **Services ID** (Apple Developer → Identifiers → Services IDs, Sign in with Apple, domain `cupd.co.uk`, return URL `https://qptwehtgqjgxpsjtzdhf.supabase.co/auth/v1/callback`), added to the Apple provider's Client IDs in Supabase next to the bundle ID, plus the provider's **secret key** (generated from the Sign in with Apple .p8 key; it expires every 6 months, so put a reminder in the calendar). Same Apple team, so the same person gets the same account as in the app.

Checked against the local test backend (14 Dec 2026, test accounts only, from a scratchpad server that swaps the production URL for the local one): sign-in, both owners' dashboards, Treats pages hidden, profile text and hours saved, cover/logo/gallery/menu photo/menu PDF uploads, team invitation by email → invite link → accept → editor access → removal, a new claim with evidence → approval → emails queued to the login email → café on the dashboard → notice dismissed. No console errors and no requests outside the site and the backend. Not checkable locally: thumbnails (the local backend serves `http`, the website shows only `https` Supabase images), the email-link landings (local Auth doesn't allow the local site's redirect URL) and Apple/Google sign-in. These are on the CM-10 checklist on cupd.co.uk.

## 6. What the website will do once connected

- Point `config.js` at the preview project (after approval) and run the same journeys against it with test accounts only.
- Keep `billing.checkoutEnabled` false until live Stripe is approved. Test mode only before that.
- Remove the fixtures from public pages unless the public demo is approved (decision 6 in README.md).
