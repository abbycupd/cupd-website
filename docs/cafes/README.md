# Cupd. for cafés: website and dashboard preview

Status on 9 December 2026: private preview on branch `feature/cafe-management` (worktree `~/cupd-cafes`). The branch has not been pushed or published. All data is fictional. There is no backend wiring, no database change, no auth change and no live payment.

Companion documents:

- [INTEGRATION.md](INTEGRATION.md): what the frontend needs from the shared backend (for the app agent)
- [STRIPE.md](STRIPE.md): Stripe architecture, webhook plan, environment variables and the steps only you can do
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
| Claim journey (as from an outreach email) | http://localhost:8790/cafes/claim/?cafe=cafe-corner |
| Interactive demo (no sign-in) | http://localhost:8790/cafes/demo/ |
| Dashboard as Owner / Editor | http://localhost:8790/business/app/?demo=1&as=owner (or `as=editor`) |
| Scanner as Treats Staff | http://localhost:8790/business/scan/?demo=1&as=staff |
| Treats product page | http://localhost:8790/treats/ |
| Sign in with preview accounts | http://localhost:8790/business/login/ (password `cupd-demo`) |

Demo mode (`?demo=1`) keeps its data in the browser tab only. It never calls a server, never charges and never sends email. The preview server serves a disabled waiting-list config, so `/treats/` can't write to the live waiting list from the preview.

## Sitemap

Public (indexable once launched):

- `/cafes/`: what Cupd is, your café is probably already on it, why claim, what you can personalise, manual verification, team, Treats, pricing, FAQ
- `/cafes/pricing/`: Café Profile free forever; Treats £19.99 per location per month; comparison table
- `/cafes/faq/`: the 15 questions, answered only with what the implementation supports
- `/cafes/demo/`: profile, Treats (customer and staff) and dashboard demos; fictional and labelled
- `/treats/`: the Treats product page with the existing waiting list unchanged

Private (noindex, noarchive, strict CSP):

- `/cafes/claim/`: find café → sign in or create account → details → sent → status
- `/business/login/`: one Cupd. account for Owners, Editors and Treats Staff
- `/business/app/`: Overview, Café profile, Insights, Team, Set-up checklist, Treats pages (Rewards, Members, Stamps & rewards, Loyalty analytics), Billing, My cafés
- `/business/app/billing/checkout/`: simulated Stripe Checkout, used only in preview and demo
- `/business/scan/`: Treats scanner (web app; works on any phone with a camera)

Retired: every old `/business/` marketing page (Founding Partners, Partner Plus, Offers, Advertise, Partners, enquiry forms) now redirects to its `/cafes/` or `/treats/` equivalent. Their content is still in git history (`cc20339`).

The main site nav and footer link "For cafés" on every page, and the homepage `#cafes` section now reads "Your café. Your story." with Claim and Manage buttons. **These are on this branch only. Merging them to `main` would publish them.**

## Customer journeys

1. **Arrives from outreach** (email or Instagram link with `?cafe=<id>`): the claim page opens with that café already chosen. Signs in or creates an account, adds business details, and the claim is sent. The status page explains that a person checks every claim.
2. **Considering it first**: `/cafes/` → demo (no sign-in) → pricing → claim.
3. **Approved owner**: lands in My cafés → Set-up checklist (story, cover, menu, hours, links, team, preview). Each step shows Done, "Saved, not published" or To do, and the next step is highlighted.
4. **Edits the page**: changes autosave as a private draft. The phone preview updates live. Publish makes them public. New photos wait for review before they appear.
5. **Adds Treats** (Owner only): Billing → choose location → review → Stripe Checkout → back to "Confirming your payment…". Treats switches on only when the webhook arrives. Then the page suggests setting up the reward.
6. **Payment problem or cancellation**: past-due shows a banner while stamps keep working. Cancelling ends Treats at the end of the paid month. Ownership, the profile and the team are never affected.

## Design direction

The existing brand: cream (#F5F1E8), ink, Courier, big tight headlines and thin rules. It's editorial rather than SaaS, with no gradients and no pill cards. It shows the product (an accurate phone preview of the café page) instead of illustrations. Motion is limited to reveal-on-scroll and the progress meters, and respects reduced-motion settings.

There are no testimonials, logos, customer counts or invented statistics anywhere. Every sample is labelled fictional.

## Test results (9 December 2026)

- **Browser suite** (`tests/business`, `npm test`): 31 of 31 pass. It covers:
  - every route at 390 and 1440 px
  - retired-page redirects
  - secrets scan
  - Owner, Editor and Treats Staff permissions
  - profile draft, publish, photo review and validation
  - claim journey, including already-claimed and duplicate refusals
  - billing: duplicate protection, decline, non-test card, activation only after the webhook, cancel at period end keeps the profile, past-due banner, live checkout off in config
  - demo isolation (no external requests, sessionStorage only, exit)
  - the existing scanner, approval and service tests
- **Demo walkthrough script**: 22 of 22 checks pass, with no external requests and no page errors.
- **Sweep** of 25 routes at 320, 390, 768 and 1440 px: no overflow, no console errors, no broken internal links, no external requests.

Bugs found and fixed while testing:

- The profile said "Draft saved" before the save had finished.
- After payment was confirmed, the billing list stayed on "Confirming" until a reload.
- The checkout page overflowed on phones.
- The password field on the login page was unstyled.

What these tests do not prove: backend security (RLS, webhook signature checks, server-side price lookup). Those need the real backend and their own tests.

## Outstanding decisions (yours)

1. **VAT**: is Cupd VAT-registered? Is £19.99 inclusive or exclusive? Will Stripe Tax be used? The site currently says "£19.99 per café location per month" with no VAT wording.
2. **Republic of Ireland pricing**: should there be a EUR price (for example €23.99), or GBP only? Outreach covers the whole island.
3. **Trial**: none is offered. The FAQ says "We haven't announced one."
4. **Outstanding rewards after cancellation**: how long can customers keep using stamps and rewards after a café's Treats ends? The FAQ says history is kept and that "we'll confirm how long customers have to use their stamps before Treats opens".
5. **Refunds**: is there a policy beyond "cancel any time, effective at period end"? Disputes and refunds are handled in the webhook plan either way.
6. **Verification**: what evidence is accepted (business email domain, phone call to the listed number, social account DM, utility bill), and should the site promise a turnaround? It currently promises none for claims. It says new photos are reviewed "usually within a working day", which also needs someone to do it.
7. **Apple Wallet**: the Treats pages label it "In development · not available yet". Keep that mention, or remove it until it ships?
8. **Public demo**: should `/cafes/demo/` ship with the fixtures (about 60 KB of fictional data in the browser), or stay preview-only?
9. **Business terms**: a short "Terms for cafés" page is needed before taking payment (subscription, cancellation, acceptable use, photo rights).
10. **Statement descriptor**: suggested `CUPD TREATS` (22 characters maximum).
11. **Apple and Google sign-in on the web**: needs Supabase Auth redirect URLs and provider settings changed in production. The login page currently says it isn't available yet.
