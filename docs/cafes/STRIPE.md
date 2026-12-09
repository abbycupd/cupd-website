# Cupd. Treats billing with Stripe: plan

This is a plan only. No Stripe object, Edge Function, webhook or database change exists yet. The preview simulates Checkout, the Customer Portal and the webhook in the browser (`business/app/billing/checkout/`, `business/app/billing/portal/`), and accepts only Stripe's public test card numbers.

## Who builds what

Contract v2.2.0 §11 puts the Edge Functions in the **app repo**: `treats-checkout`, `treats-portal` and `treats-stripe-webhook`. The website only calls the first two as the signed-in user with `{ business_id }`, follows the Stripe URL they return, and polls `business_treats_status` afterwards. This file is the Stripe-side plan and the dashboard steps.

## Principles

- **One subscription per café.** One café = one business (contract §4). The subscription item has quantity 1 and carries `metadata.business_id`.
- **No trial and no promotion codes.** The price comes from server config, never the browser.
- **The server checks the person.** The caller needs `billing.manage` (Owners only) for that café.
- **No duplicates.** Refuse when the café already has a current subscription; reuse an open Checkout Session instead of creating a second one.
- **The webhook is the only thing that turns Treats on.** The return page shows "Confirming your payment…" and polls. It never grants anything from the URL. Test-mode events never entitle real cafés, and live mode counts only once `billing_live` is on.
- **Billing never touches ownership.** Cancelling, failed payments, refunds and disputes change Treats for that café only. The claim, profile, team and insights stay.

## Refunds

No automatic prorated refunds for voluntary cancellations, subject to legal requirements. Cancelling takes effect at the end of the paid period, and proration is off in the Customer Portal. Any refund is issued by hand from the Stripe Dashboard.

## Flow

1. An Owner presses **Start Treats** → review dialog → `treats-checkout`:
   - checks the JWT and `billing.manage`, and that `cafe_management` is on
   - refuses with `already_subscribed`, or reuses an open session
   - finds or creates the Stripe Customer for the business
   - creates a Checkout Session (`mode=subscription`, server-side price, quantity 1, metadata). Return URLs are built server-side: `/business/app/billing/?checkout=success&business_id=<id>` and `…?checkout=cancelled&business_id=<id>`
2. The customer pays on Stripe.
3. `treats-stripe-webhook`:
   - verifies the signature with the raw body; rejects otherwise
   - is idempotent per event id, and ignores out-of-order events (re-fetch the subscription from Stripe rather than trusting the event body)
   - updates the café's Treats state
4. The billing page polls `business_treats_status` until `state = active`.
5. **Manage in Stripe** calls `treats-portal`, which returns a Customer Portal URL. The portal returns to `/business/app/billing/?portal=return&business_id=<id>`.

## When Treats ends (contract §11.3)

1. `treats_end` = end of the paid period + grace (3 days, or 7 if the last payment failed).
2. 30 days of `honour`: staff can redeem rewards the balance already covers; no new stamps or members (`treats_paused`).
3. Then `paused` (`honour_period_ended`). Balances are kept for 24 months, with 30 days' notice to customers before any expire. Re-subscribing resumes everything.

## Events to handle

| Event | Action |
|---|---|
| `checkout.session.completed` | Link session → subscription; apply the subscription (re-fetched) |
| `customer.subscription.created` / `.updated` | Status, `current_period_end`, `cancel_at_period_end` |
| `customer.subscription.deleted` | Start the grace → honour → paused sequence |
| `invoice.paid` | Clear `past_due` |
| `invoice.payment_failed` | `past_due`; banner for Owners; stamps keep working while Stripe retries |
| `invoice.payment_action_required` | Same banner, asking the Owner to complete authentication |
| `charge.refunded` | Record only. A refund doesn't cancel by itself |
| `charge.dispute.created` / `.closed` | Record and alert an admin. Don't switch Treats off automatically |
| `checkout.session.expired` | Mark the checkout expired |

**Reconciliation**: a daily scheduled job compares active Stripe subscriptions with the database, fixes drift and logs it.

**Cancelling**: only in the Customer Portal, configured to cancel at period end. Resuming before the period end is allowed.

## Environment variables

Server-side only: Supabase Edge Function secrets, never in the repo or the browser.

| Name | What |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` now; `sk_live_…` only after your approval |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from the webhook endpoint |
| `STRIPE_PRICE_TREATS_GBP` | `price_…` for £19.99 per month |
| `STRIPE_PRICE_TREATS_EUR` | provisional €24.99 price; set only when payments are approved |
| `STRIPE_PORTAL_CONFIGURATION` | `bpc_…` (optional; otherwise the default) |
| `SITE_URL` | `https://cupd.co.uk`, used to build the return URLs server-side |
| `SUPABASE_SERVICE_ROLE_KEY` | already available to Edge Functions; used only server-side to write billing tables |

Public (safe in `business/assets/config.js`): `billing.stripeMode` (`test` or `live`, display only) and `billing.checkoutEnabled` (stays `false` until you approve).

## Steps only you can do (test mode first)

1. In the Stripe Dashboard, switch to **Test mode**.
2. Settings → Business: business name, support email and the statement descriptor. Proposed `CUPD`, but Stripe needs 5 to 22 characters: use `CUPD TREATS` or `CUPD.CO.UK`.
3. Product catalogue → **Add product**: "Cupd. Treats", description "Digital loyalty for one café". Price: £19.99, recurring monthly, no trial. Decide tax behaviour first (inclusive or exclusive); see decision 1 in README.md. Copy the `price_…` id.
4. Add the provisional EUR price (€24.99 a month, decided 9 Dec 2026, to confirm) to the same product. The server chooses the currency from the café's country (contract v2.3.0 §11.2).
5. Settings → Billing → **Customer portal**:
   - allow updating the payment method and viewing invoices
   - allow cancelling, **at end of billing period** only
   - don't allow switching plans or changing quantity
   - add links to the terms and privacy pages
6. Settings → Billing → **Subscriptions and emails**: turn on Smart Retries and failed-payment emails. Decide when a subscription is cancelled after retries fail (suggested: mark it unpaid, then cancel after 14 days).
7. Developers → **Webhooks**: add an endpoint at `https://<project-ref>.supabase.co/functions/v1/treats-stripe-webhook` with the events in the table above. Copy the signing secret.
8. Developers → API keys: copy the **test** secret key.
9. Put the keys and IDs from steps 3, 7 and 8 into Supabase Edge Function secrets (or hand them to whoever deploys them). Never paste them into chat, the repo or the website.
10. Later, for live: repeat steps 2–8 in live mode, but only after the VAT, terms and pricing decisions are approved.

Test cards for test mode: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined, `4000 0000 0000 9995` has insufficient funds, and `4000 0025 0000 3155` needs authentication.
