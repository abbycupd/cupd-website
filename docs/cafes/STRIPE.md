# Cupd. Treats billing with Stripe: plan

This is a plan only. No Stripe object, Edge Function, webhook or database change exists yet. The preview simulates Checkout and the webhook in the browser (`business/app/billing/checkout/`), and accepts only Stripe's public test card numbers.

## Principles

- **One subscription per café location.** The subscription item has quantity 1. Each Checkout Session carries `metadata.location_id` and `metadata.business_id`, and the same on `subscription_data.metadata`.
- **The server decides the price and checks the person.** The Edge Function looks up the Treats price ID from server config, never from the browser. It checks that the caller is the **Owner** of the business that owns the location (via `business_members`, server-side).
- **No duplicates.** Before creating a session, refuse if the location already has a live subscription (`trialing`, `active`, `past_due`). Reuse an open session for the same location instead of creating a second one. A unique index on live per-location subscriptions backs this up.
- **The webhook is the only thing that turns Treats on.** The success URL shows "Confirming your payment…" and polls. It never grants anything.
- **Billing never touches ownership.** Cancelling, failed payments, refunds and disputes change the `treats` entitlement for that location only. The claim, profile, team and insights stay.

## Flow

1. The Owner presses **Start Treats** on a location → review dialog → `create-checkout` Edge Function:
   - checks the caller's JWT; checks they're the Owner of that location's business
   - refuses with `already_subscribed`, or reuses an open session
   - finds or creates the Stripe Customer for the business (store `stripe_customer_id` on `businesses`)
   - creates a Checkout Session with `mode=subscription`, the server-side `price`, quantity 1, metadata, `client_reference_id=location_id`, `success_url=…/business/app/billing/?checkout=success&session_id={CHECKOUT_SESSION_ID}` and `cancel_url=…?checkout=cancelled`
   - records the session (`billing_checkouts`: id, location_id, status open, created_by)
2. The customer pays on Stripe.
3. A webhook arrives at the `stripe-webhook` Edge Function:
   - verifies the signature with the raw body and `STRIPE_WEBHOOK_SECRET`; rejects otherwise
   - inserts `event.id` into `billing_webhook_events`; if the id is already there, returns 200 and does nothing (idempotent)
   - **re-fetches the subscription from Stripe** rather than trusting the event body. This handles out-of-order events, together with the existing stale-event guard in `billing_apply_subscription_event` (compare `event.created` and the subscription's state)
   - upserts `business_subscriptions` for `location_id`, and the entitlement follows from it
4. The billing page polls `checkoutStatus` and shows "Treats is on at …" once applied.

## Events to handle

| Event | Action |
|---|---|
| `checkout.session.completed` | Link session → subscription; mark the checkout complete; apply the subscription (re-fetched) |
| `customer.subscription.created` / `.updated` | Upsert status, `current_period_end`, `cancel_at_period_end` |
| `customer.subscription.deleted` | Status `canceled`; Treats off for that location |
| `invoice.paid` | Record the invoice; clear past_due |
| `invoice.payment_failed` | Status `past_due`; banner for the Owner; stamps keep working during a grace period (Stripe Smart Retries) |
| `invoice.payment_action_required` | Same banner, asking the Owner to complete authentication |
| `charge.refunded` | Record only. A refund doesn't cancel by itself unless you cancel in Stripe too |
| `charge.dispute.created` / `.closed` | Record and alert an admin. Don't switch Treats off automatically |
| `checkout.session.expired` | Mark the checkout expired |

**Reconciliation**: a daily scheduled function lists active subscriptions from Stripe and compares them with `business_subscriptions`. It fixes drift and logs it. It also catches any missed webhook.

**Cancelling**: through the Customer Portal (configured to cancel at period end only) or `setCancel` → `subscription.update({cancel_at_period_end})`. Resuming before the period end is allowed.

## Environment variables

Server-side only: Supabase Edge Function secrets, never in the repo or the browser.

| Name | What |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_…` now; `sk_live_…` only after your approval |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` from the webhook endpoint |
| `STRIPE_PRICE_TREATS_GBP` | `price_…` for £19.99 per month |
| `STRIPE_PRICE_TREATS_EUR` | only if a EUR price is approved |
| `STRIPE_PORTAL_CONFIGURATION` | `bpc_…` (optional; otherwise the default) |
| `SITE_URL` | `https://cupd.co.uk`, used for the success and cancel URLs |
| `SUPABASE_SERVICE_ROLE_KEY` | already available to Edge Functions; used only server-side to write billing tables |

Public (safe in `business/assets/config.js`): `billing.functionsUrl` (the Edge Functions base URL), `billing.stripeMode` (`test` or `live`, display only) and `billing.checkoutEnabled` (stays `false` until you approve).

## Steps only you can do (test mode first)

1. In the Stripe Dashboard, switch to **Test mode**.
2. Settings → Business: business name, support email and the statement descriptor (suggested `CUPD TREATS`).
3. Product catalogue → **Add product**: "Cupd. Treats", description "Digital loyalty for one café location". Price: £19.99, recurring monthly. Decide tax behaviour first (inclusive or exclusive); see decision 1 in README.md. Copy the `price_…` id.
4. If the EUR price is approved, add a second price to the same product.
5. Settings → Billing → **Customer portal**:
   - allow updating the payment method and viewing invoices
   - allow cancelling, **at end of billing period** only
   - don't allow switching plans or changing quantity
   - add links to the terms and privacy pages
6. Settings → Billing → **Subscriptions and emails**: turn on Smart Retries and failed-payment emails. Decide when a subscription is cancelled after retries fail (suggested: mark it unpaid, then cancel after 14 days).
7. Developers → **Webhooks**: add an endpoint at `https://<project-ref>.supabase.co/functions/v1/stripe-webhook` with the events in the table above. Copy the signing secret.
8. Developers → API keys: copy the **test** secret key.
9. Put the keys and IDs from steps 3, 7 and 8 into Supabase Edge Function secrets (or hand them to whoever deploys them). Never paste them into chat, the repo or the website.
10. Later, for live: repeat steps 2–8 in live mode, but only after the VAT, terms and pricing decisions are approved.

Test cards for test mode: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined, `4000 0000 0000 9995` has insufficient funds, and `4000 0025 0000 3155` needs authentication.
