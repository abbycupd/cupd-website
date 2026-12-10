# Cupd. for cafés: website and dashboard preview

Status on 10 December 2026: branch `feature/cafe-management` (worktree `~/cupd-cafes`), pushed to GitHub. The public For cafés pages are live on cupd.co.uk (main `3d2d34f`). The claim, sign-in and dashboard pages are not deployed. They run on in-browser fixtures that follow backend contract v2.3.0, plus the v2.4.0 owner limit. Nothing is connected to Supabase or Stripe: there are no database changes, no auth changes, no real emails and no live payments. The launch order is in [LAUNCH-PLAN.md](LAUNCH-PLAN.md).

Companion documents:

- [INTEGRATION.md](INTEGRATION.md): how the website maps onto contract v2.5.1, what is simulated, open questions for the app agent, and the steps to connect
- [STRIPE.md](STRIPE.md): Stripe set-up for Treats, and the steps only you can do
- [LAUNCH-PLAN.md](LAUNCH-PLAN.md): the joint integration and deployment plan, with rollback
- [CAFE-TERMS-DRAFT.md](CAFE-TERMS-DRAFT.md): terms for cafés, draft for legal review
- Outstanding decisions are at the end of this file

## How to open the preview

```sh
cd ~/cupd-cafes
PORT=8790 CUPD_DEV_DATA=cafes-fixture-db.json node tests/business/dev-server.mjs
```

Then open:

| What | URL |
|---|---|
| For cafés landing page | http://localhost:8790/cafes/ |
| Pricing | http://localhost:8790/cafes/pricing/ |
| Questions from cafés | http://localhost:8790/cafes/faq/ |
| Claim journey (as from an outreach email) | http://localhost:8790/cafes/claim/?cafe=cafe-tidewater |
| Interactive demo (no sign-in) | http://localhost:8790/cafes/demo/ |
| Dashboard as Owner / Editor | http://localhost:8790/business/app/?demo=1&as=owner (or `as=editor`) |
| Scanner as Treats Staff | http://localhost:8790/business/scan/?demo=1&as=staff |
| Treats product page | http://localhost:8790/treats/ |
| Sign in with preview accounts | http://localhost:8790/business/login/ (password `cupd-demo`) |

Preview accounts (all fictional):

| Email | Who |
|---|---|
| owner@example.com | Alex: Owner of Cupd Café (Treats on) and Cupd Café Quay (no Treats) |
| chris@example.com | Second Owner of Cupd Café |
| manager@example.com | Editor at Cupd Café Quay |
| barista@example.com | Treats Staff at three cafés |
| new@example.com | No café yet: two claims (one needs more information) and an invitation |

Demo mode (`?demo=1`) keeps its data in the browser tab only. It never calls a server, never charges and never sends email. Emails that the real server would send (invitations, confirmation and reset links) appear in the preview as "Open email (preview)" links.

## Sitemap

Public (indexable once launched):

- `/cafes/`: why claim, what you can add, manual verification, team roles, Treats, pricing, FAQ
- `/cafes/pricing/`: Café Profile free; Treats £19.99 a month for each café; no trial; comparison table
- `/cafes/faq/`: answered only with what the contract supports
- `/cafes/demo/`: profile editor, Treats (customer and staff) and dashboard demos; fictional and labelled
- `/treats/`: the Treats product page with the existing waiting list unchanged

Private (noindex, strict CSP):

- `/cafes/claim/`: sign in or create an account → find your café → business details → sent → status
- `/cafes/invite/`: accept or decline an email invitation (the token is removed from the address bar before any request)
- `/cafes/confirm/`, `/cafes/reset/`: email confirmation and password reset landing pages
- `/business/login/`: one Cupd. account for Owners, Editors and Treats Staff
- `/business/app/`: Overview, Café profile, Insights, Team, Set-up checklist, Treats pages (Treats card, Members, Stamps & rewards, Treats analytics), Billing, My cafés
- `/business/app/billing/checkout/` and `/business/app/billing/portal/`: simulated Stripe Checkout and Customer Portal, used only in the preview and demo
- `/business/scan/`: Treats scanner (web app; any phone with a camera)

Retired: every old `/business/` marketing page now redirects to its `/cafes/` or `/treats/` equivalent. Their content is still in git history (`cc20339`).

The main site nav and footer link "For cafés" on every page. **This is on this branch only. Merging it to `main` would publish it.**

## Customer journeys

1. **Arrives from outreach** (link with `?cafe=<id>`): the claim page asks them to sign in or create an account first (search needs a signed-in user), then opens with that café chosen. They add a business name, business email and an optional note. A person at Cupd. checks every claim. If more information is needed, the claim shows Cupd.'s message and can be sent again.
2. **Considering it first**: `/cafes/` → demo (no sign-in) → pricing → claim.
3. **Approved owner**: My cafés → Set-up checklist (description, cover, story, hours, menu, details, links, team, preview). Ticks come from the saved profile, not from a stored checklist.
4. **Edits the profile**: the phone preview updates as they type. **Save and publish** sends only the changed fields with the version it started from; it goes live in the app at once and is added to the change history. If someone else saved first, they can load the other version or keep theirs. Photos are resized in the browser before upload. Cupd. can hide content, and the editor shows the reason.
5. **Builds the team** (Owners): invite by email as Owner, Editor or Treats Staff. The person accepts from the email link or from My cafés. A café can have several Owners; the last one can't leave or be demoted.
6. **Adds Treats** (Owners): Billing → Start Treats → Stripe Checkout → back to "Confirming your payment…". Treats switches on only when the webhook arrives. Card changes and cancelling happen in Stripe's Customer Portal.
7. **Payment problem or cancellation**: past-due shows a banner while stamps keep working. After Treats ends there are 30 days when staff can only redeem rewards already earned, then cards pause and balances are kept for 24 months. Ownership, the profile and the team are never affected.

## Design direction

The existing brand: cream (#F5F1E8), ink, Courier, big tight headlines and thin rules. It's editorial rather than SaaS, with no gradients and no pill cards. It shows the product (an accurate phone preview of the café profile) instead of illustrations. Motion is limited to reveal-on-scroll and the progress meters, and respects reduced-motion settings.

There are no testimonials, logos, customer counts or invented statistics. The sample café is "Cupd Café" (14 Market Street, Exampletown) and every sample is labelled fictional.

## Test results (9 December 2026)

- **Browser suite** (`tests/business`): 34 of 34 pass. It covers:
  - every route at 390 and 1440 px; private pages noindex with a strict CSP and no wildcard sources
  - retired-page redirects and a secrets scan
  - the Supabase adapter: contract 2.5.1, a mapping for every operation, no keys, no v1-only names
  - the return-path allowlist (`next.js`), including `//evil.com`, `/\evil.com`, `javascript:`, `%2F%2F`, `@`, `..` and absolute URLs
  - Owner, Editor and Treats Staff permissions, per café
  - customer data minimisation: no names outside a live scan, card references only, staff by username, insights counts 1–4 hidden
  - profile save and publish, version conflict, server-matching validation, media checks
  - claims (sign in first, refusals, resubmitting), invitations by link and from My cafés (the token never appears in a request)
  - billing: duplicate protection, declined card, activation only after the webhook, portal cancel at period end, the 30-day redemption-only period, past-due banner, live checkout off in config
  - feature flags and Treats states checked on every call; free management never depends on Treats
  - demo isolation, the scanner, approvals and the existing service tests

What these tests do not prove: backend security (RLS, webhook signature checks, server-side price lookup, rate limits). Those belong to the app repo and need their own tests against the real backend.

## Decisions

Decided on 9 December and reflected in the copy: no trial; one subscription per café; 30 days to redeem after Treats ends; balances kept 24 months; existing Cupd accounts only; manual claim approval; saved changes publish immediately.

Decided on 9 December (second round):

- **VAT**: the temporary VAT wording is removed. VAT treatment is confirmed before payments are enabled.
- **GBP**: £19.99 per café per month, no trial.
- **EUR**: €24.99 per café per month, provisional. In `config.js` under `pricing.provisional`, shown on no page, not for sale.
- **Refunds**: no automatic prorated refunds for voluntary cancellations, subject to legal requirements. On the pricing page and FAQ with "This doesn't affect your legal rights".
- **Claims**: approved by hand, using evidence of ownership or authorisation. The FAQ lists examples and asks people not to send personal ID (contract v2.3.0 §6).
- **Apple Wallet**: removed from every public page, including the demo, until it's built and tested.
- **Public demo**: kept, labelled as a demo, isolated from production data (fixtures in the tab, `connect-src 'self'`). Its checkout asks for no card details.
- **Terms for cafés**: draft for review in [CAFE-TERMS-DRAFT.md](CAFE-TERMS-DRAFT.md). Not published.
- **Statement descriptor**: `CUPD.CO.UK` (decided 10 Dec; `CUPD` alone is under Stripe's 5-character minimum).
- **Editors**: two per café, free, counting open invitations. Enforced in the fixtures as `editor_limit` (contract v2.3.0).

## Outstanding (yours)

1. **Statement descriptor**: decided 10 Dec: `CUPD.CO.UK`.
2. **EUR**: €24.99 stays provisional until payments open.
3. **VAT**: inclusive or exclusive, and whether to use Stripe Tax.
4. **Terms for cafés**: review the draft. It needs a legal review before it's published or linked from checkout.
5. **Connecting**: the project ref and anon key, and the two Supabase Auth redirect URLs (`/cafes/confirm/`, `/cafes/reset/`), are shared and changed only with your approval, preview branch first. See INTEGRATION.md.
6. **Launching online management**: the website shows "opening soon" and sends claims to the app. Turning on the web claim, sign-in and dashboard is a separate approval.
