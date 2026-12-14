# Free café management: integration and deployment plan

Plan for approval, 10 December 2026. Written jointly by the website session (`cupd-website-57`, `~/cupd-cafes`) and the app session (`cupd-6a`, `~/cupd`). The database half is in the app repo: `docs/business-loyalty/cafe-management-launch.md`. This file adds the website steps and shows both in one order.

**Nothing in this plan has been applied.** No migration has run, nothing is connected to Supabase, no email has been sent and payments are off. Every step marked **(approval)** waits for Abby's explicit go-ahead for that step.

## What launches

Free café management, on its own, with no dependency on Treats. Café owners can:

- claim their café on the website or in the app (one queue)
- add evidence of ownership on the website
- sign in to the dashboard with their Cupd. account
- edit the profile: story, photos, menus, coffee, dietary options, amenities, hours and links
- invite and manage up to 2 Editors and 3 Owners per café
- manage several cafés from one account
- see Treats as an optional upgrade, shown as "coming soon"

Owners approved in the app before this launch get their café without claiming again.

Treats, checkout and billing come later as a separate bundle (T). Payments stay off.

## Decisions already made

| Decision | Where it lives |
|---|---|
| Statement descriptor `CUPD.CO.UK` | contract §11.2, STRIPE.md |
| EUR €24.99 provisional | contract §11.2, `config.js` `pricing.provisional` |
| 2 free Editors per café, counting open invitations; expired, revoked, accepted and declined ones don't count | contract §4 (v2.4.0); fixtures; tests |
| Up to 3 Owners per café, counted the same way (`owner_limit`) | contract §4 (v2.4.0); fixtures; tests |
| The last Owner can't leave, be removed or be demoted (`last_owner`) | contract §4; tests |
| Claim evidence: private bucket, no read policy, PDF/JPEG/PNG up to 10 MB, 5 per claim, deleted 90 days after the decision, no personal ID | contract §6; claim page; tests |
| Existing approved owners never claim again: clean cases only, dry run first, ambiguous cases reviewed by hand | contract §6; `admin_backfill_claim_owners`; tests |
| Claiming in both the app and the website, one queue | contract §6 |

## Decisions needed before the preview run

1. **Approve this plan.**
2. **Apple and Google sign-in on the website.** Owners who signed up in the app with Apple or Google have no password, so they can't sign in to the website today. Options:
   - **(a)** turn on Sign in with Apple and Google for the website in Supabase Auth (an Apple Services ID and the web redirect URL); or
   - **(b)** let them set a password with "Forgotten your password?". This works for Google addresses. Apple "Hide My Email" addresses only receive the email if `cupd.co.uk` is registered with Apple's private relay.

   Recommended: (a), with (b) as the fallback. **This can lock out existing owners**, so it should be settled before CM-12. Run the read-only audit in the "Checks" section first. P3b and P3c follow from this decision.
3. **Retention scheduler** (from the app session). The 90-day evidence deletion needs something to run it. pg_cron was excluded on 6 December. Until it's decided, `storage-cleanup` runs whenever the outbox wakes it, plus a manual admin call.
4. **Sharing the preview branch's project ref and anon key with the website session**, for the preview run only.

## Order of work

P = prerequisite, CM = database (app session), W = website (this session), A = app release.

| Step | What | Who | Approval | Rollback |
|---|---|---|---|---|
| W-0 | **Done.** Website adapter on contract v2.5.0: claim evidence (with `p_file_name`), `claim_id` from `submit_cafe_claim`, username sign-up, owner and editor limits, ledger by `p_card_ref` only, card branding removed (D8: the card shows the café name and the profile logo), and the `email_mismatch` fixes on the invite page, including changing the account email. Migration and permission tests. Contract v2.5.1: cover and logo uploads replace the previous one on the server, removing already-removed media succeeds, card references shown as `#K7M2Q9`, and `/cafes/confirm/` handles `email_change` as well as signup. 61 automated tests pass. Call log in `docs/cafes/rpc-calls.json`. Pushed to `feature/cafe-management`. **Nothing live changes.** | website | no | — |
| P1 | Security fixes sec-03, sec-01, sec-02 applied and verified | Abby | yes | runbook |
| P2 | perf-01 applied, 24 h monitoring | Abby | yes | runbook |
| P3 | Resend: `cupd.co.uk` sender domain verified (SPF, DKIM, DMARC) | Abby | yes | DNS |
| P3b | `cupd.co.uk` registered as a sender with Apple's private email relay (Apple Developer → Services → Sign in with Apple for Email Communication), so claim and invitation emails reach Hide My Email addresses. **The `email_mismatch` fix depends on this:** Supabase's Secure email change also asks the current address to confirm, and for a Hide My Email account that confirmation only arrives once P3b is done. Until then, the only fix that works is fix 1 (the owner re-invites the relay address). | Abby | yes | remove the registration |
| P3c | **Decided 14 Dec: (a).** Apple and Google buttons are built (W-2). Abby adds the Apple Services ID and secret key to the Supabase Apple provider; Google needs nothing new. See INTEGRATION.md §5b. | Abby | yes | `service.oauth: []` hides the buttons |
| P6 | step32 moves out of the next app release and becomes CM-2 | Abby | confirm | — |
| CM-local | App session writes CM-0…CM-9 and the two Edge Functions, with local database and Deno tests | app | no | — |
| P4 | **Preview branch.** Abby creates it. The app session applies CM-0…CM-9 there with test accounts only. | Abby + app | yes | delete branch |
| W-1 | **Preview run.** The website points a local build (never committed, never deployed) at the branch, with supabase-js vendored and the branch URL added to the private pages' CSP. The scripted end-to-end checklist runs from localhost (see "Checklist"). Delete the branch the same day. | website + app | yes (ref and key) | delete branch |
| A-1 | App build with owner content on the café page, Settings business section, invitations and the claim screen on `submit_cafe_claim`. Submitted to App Review. **Condition of submitting:** every new app call fails closed, so nothing extra renders and no error shows while the functions are missing or the flag is off (App Review sees the build before CM-1). | app / Abby | yes | previous build |
| P5 | A-1 approved by App Review. **CM-12 can't happen before this**: profiles are seen in the app only, so without it owners would edit content nobody sees. | Apple / Google | — | — |
| CM-0 | Read-only preflight and snapshot on production | Abby | yes | — |
| CM-1…CM-5 | Foundation, claims, profiles, invitations and limits, storage buckets. Flag `cafe_management` stays **off**. | Abby (app session prepares) | yes, each step | `cm-9x` rollbacks (they refuse while data exists) |
| CM-6 | Edge Functions `transactional-email` and `storage-cleanup`, `EMAIL_MODE=off` | Abby | yes | `EMAIL_MODE=off` or undeploy |
| CM-7 | Outbox wake-up trigger | Abby | yes | drop trigger; emails wait |
| CM-8 | Auth redirect URLs: exactly `https://cupd.co.uk/cafes/confirm/`, `https://cupd.co.uk/cafes/reset/` and `https://cupd.co.uk/business/login/` (Apple and Google return there). A production Auth setting. | Abby | yes | remove the three URLs |
| CM-9 | Backfill function installed (no run yet) | Abby | yes | drop function |
| W-2 | **Built 14 Dec on `feature/cafe-management` (contract v2.6.0), not merged; checked against the local test backend (INTEGRATION.md §5b).** **Website production build, on a branch, not merged.** `config.js` gets the production project URL and the **public anon key** (designed to be public, the same key the app ships). supabase-js is vendored and pinned. CSP `connect-src` and `img-src` name the one project, with no wildcard. The claim, invite, confirm, reset, login and dashboard pages are added back. Run the tests and a second review of the diff. | website | yes (review) | — |
| CM-10 | Flag → `allowlist` (test accounts). Merge W-2 to `main`. The new pages are live but unlinked and `noindex`, and refuse everyone except test accounts (`feature_unavailable`). Run the checklist on **cupd.co.uk** with test accounts. `EMAIL_MODE=allowlist`. | Abby + both | yes | flag `off`; `git revert` the W-2 merge |
| CM-11 | Backfill: dry run, Abby approves the list, real run. Clean (A_ready) cases only. | Abby | yes | `admin_undo_backfill(batch_id)` |
| CM-12 + W-3 | Flag `cafe_management` → `on`, `EMAIL_MODE=on`. The website publishes the public copy change: "Claim your café" goes to `/cafes/claim/`, "Sign in" appears, and "opening soon" labels come off. D9 notices go out to migrated owners. | Abby + website | yes | flag `off` (instant: every management call refuses); `git revert` W-3 |
| T | Treats, catalogue and billing bundle, later. `billing_live` stays off until VAT is decided. | later | yes | — |

Treats never blocks any step above. The website shows Treats as "coming soon" with the waiting list until T.

## Checklist (preview run W-1, then production CM-10 with test accounts)

Each line is a manual step with an expected result. The automated equivalents already pass on the fixtures (`tests/business/`).

1. Sign up on the website with a username. A taken or invalid username is refused before sign-up. The confirmation email arrives only at an allowlisted test address.
2. Claim a café, which queues a "received" email. Upload a PDF and a PNG; a GIF and an 11 MB file are refused, and a sixth file is refused. The claimant sees names and sizes only. The reviewer opens the files in Studio.
3. Request more information, then upload again. Approve: an email is sent, the owner membership appears, and the dashboard opens.
4. Edit the profile: story, coffee, dietary options, amenities and hours. Upload photos and a menu PDF. The app build shows them. Hide an item as admin: the owner sees why, and the app no longer shows it.
5. Invite an Editor, who accepts. Invite a second Editor; a third is refused (`editor_limit`). Revoke one, then invite again. Promote to a third Owner; a fourth is refused (`owner_limit`). The last Owner can't leave.
6. Wrong-account invitation: `email_mismatch`. An unconfirmed email: `email_unverified`. An expired link: `invalid_or_expired`.
7. An Editor tries team, Treats, billing and another café: all refused. Treats Staff try the profile: refused. A signed-in stranger: refused. Signed out: refused.
8. Public profile as a normal app user: no team, claim, evidence, billing or hidden content, and small counts are null.
9. Backfill dry run on test data, the real run, then undo (refused after an edit).
10. Kill switch: flag `off`. The dashboard says café management isn't switched on, and nothing can be changed.
11. The demo still runs on fixtures, with no request to Supabase.
12. Existing site: homepage, App Store links, Treats waiting list, Objects, journal, `/auth/callback/` and the Apple association file all still work.

## Website rollback (revert, never force-push)

Each website release is its own commit on `main`. To roll one back:

```sh
cd ~/cupd-release            # or any clone
git fetch origin && git checkout main && git pull --ff-only
git revert --no-edit <commit>   # creates a new commit that undoes it
git push origin main            # GitHub Pages redeploys in about a minute
```

- Current production commit: `3d2d34f` (For cafés pages). The one before it: `d6dee26`.
- To undo today's pages: `git revert --no-edit 3d2d34f`.
- For a merge commit (W-2 or W-3): `git revert --no-edit -m 1 <merge-commit>`.
- A revert keeps history, so it's safe while others push. Rolling forward again is `git revert <the-revert-commit>`.

## Checks

Read-only, before CM-12. Nothing changes.

- Run `08-cafe-ownership-audit-readonly.sql` (app repo) and read the `signin` rows: how many owners of approved claims sign in with email, Apple or Google, and how many have Hide My Email addresses. That sizes decision 2 and P3b.

## Security notes

- The website uses the public anon key only. No service-role key, webhook secret, Stripe key or Resend key exists anywhere in the website repo, and a test checks that.
- Claim evidence: upload-only from the browser, to a server-reserved path. The adapter never reads, lists or signs URLs for `claim-evidence`.
- Public profile reads return only the published fields (contract §9), and a test checks the keys.
- The demo can't reach Supabase, even with a real backend configured, and a test checks that.
- The repo is public. Committed fixtures are fictional (`example.com`, `*.example` addresses), and no evidence files are stored anywhere in it.
