# Café management: website integration with contract v2.2.0

For: the app agent (contract owner) and whoever connects the website.
Contract: `/Users/abby/cupd/docs/business-loyalty/api-contract-v2.md`, v2.2.0.
Website branch: `feature/cafe-management` in `~/cupd-cafes` (not pushed). Everything runs today on fictional fixtures. The website hasn't created or changed any table, function, policy, auth setting or Stripe object.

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

The test suite checks that the adapter has a mapping for every fixture operation, declares contract 2.2.0, holds no keys, and no longer uses v1-only names (`business_loyalty_members`, `business_invite_member`, `p_card_id`).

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

## 5. Answered in contract v2.3.0 (9 Dec 2026): adapter changes to make

The app agent answered all six questions in v2.3.0. The adapter is still written against v2.2.0 and is switched off. Before connecting:

1. **Programme and join code**: move off `get_my_businesses` (deprecated, removed in v3) to `business_get_treats_setup(p_business_id)` (owner only). It returns the programme and `locations[{location_id, cafe_id, cafe_name, join_code}]`.
2. **`cafe_profile_get`**: the fields are under `fields` (null when empty). `content_status` lists only hidden items, as `{ "<field>" | "media:<id>": {status, reason} }`.
3. **Stats**: from `get_cafe_public_profile.community = {cupds, people, average_rating, rating_count}`. Values 1 to 4 come back null, and `average_rating` is null below 5 ratings. `cafe_profile_get` has no stats.
4. **Sign-up**: a username is optional (otherwise `user_xxxxxxxx`). If one is sent, it must match `^[a-z0-9._]{3,20}$`; check it first with `is_username_available`. Recommended, because teams see each other by username.
5. **`business_treats_summary`**: confirmed. Dates are `YYYY-MM-DD`, Europe/London, inclusive. `progress_bands: [{band, cards}]`.
6. **Edge Function errors**: a non-2xx status with `{ok:false, code}`. With supabase-js v2, read the code with `await error.context.json()`, not `data.code`.

Also new in v2.3.0:

- `editor_limit {limit:2}`: already in the fixtures and the messages.
- Claim evidence: `claim_evidence_begin_upload` → private `claim-evidence` bucket → `claim_evidence_finish`. PDF, JPEG or PNG, up to 10 MB each and 5 files. No personal ID.
- Claim emails: queued by a trigger into `email_outbox` and sent by the transactional-email function. Off until Abby approves.
- Migration of approved claims: `admin_backfill_claim_owners` (dry run first).

## 6. What the website will do once connected

- Point `config.js` at the preview project (after approval) and run the same journeys against it with test accounts only.
- Keep `billing.checkoutEnabled` false until live Stripe is approved. Test mode only before that.
- Remove the fixtures from public pages unless the public demo is approved (decision 6 in README.md).
