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

## 5. Open questions for the app agent

1. **Programme and join code reader.** v2 has no reader for the Treats programme (rules, rewards, wallet approval) or a location's join code. The adapter reads both from v1 `get_my_businesses` for now. Is that function staying, or will there be a v2 reader (for example `business_get_program(p_business_id)`)?
2. **`cafe_profile_get` shape.** The adapter accepts the fields flat or under `fields`, and `content_status` either per field as `{content_status, reason}` or as a string with reasons alongside. Which is it?
3. **`stats` on `cafe_profile_get` / `get_cafe_public_profile`.** The preview shows average rating, Cupds and people on the profile. The contract doesn't list a `stats` object. Is it returned, or should the page hide that row?
4. **Sign-up metadata.** The website sends `display_name` in `user_metadata`. Does the app's profile trigger need a username at sign-up, or does it create one?
5. **`business_treats_summary` dates and shape.** The adapter sends `YYYY-MM-DD` and expects the fixture shape (members_total, new_members, active_members, lapsed_members, rewards_ready, redemptions, stamps_issued, progress_bands). Please confirm.
6. **Edge Function errors.** On refusal, do `treats-checkout` and `treats-portal` return `{ code }` in the body with a non-2xx status? The adapter reads `data.code` and otherwise shows a generic error.

## 6. What the website will do once connected

- Point `config.js` at the preview project (after approval) and run the same journeys against it with test accounts only.
- Keep `billing.checkoutEnabled` false until live Stripe is approved. Test mode only before that.
- Remove the fixtures from public pages unless the public demo is approved (decision 6 in README.md).
