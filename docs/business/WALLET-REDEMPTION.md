# Redeeming rewards from an Apple Wallet pass: investigation

**Status:** investigation only (4 Dec 2026). **Nothing is built or changed.** The current rule stands until Abby approves something else:

> A Wallet pass can **stamp** but not **redeem**. To redeem a reward, the customer shows the live code in the Cupd. app (60 s, single use). The scanner explains this, and the backend refuses with `needs_app_code`.

Inputs:
- the app session's backend view, `cupd/docs/business-loyalty/apple-wallet-setup.md` §5;
- API contract v1.0.0;
- the website scanner as built.

## 1. Why the Wallet pass can't redeem today

The pass barcode (`CUPD:P1:<pass>:<mac>`) is **static** until it's rotated. Anyone who has seen it can present it:
- a screenshot;
- a forwarded `.pkpass`;
- a photo taken over the counter.

That's acceptable for **stamps**:
- each stamp is small;
- the backend caps them (cooldown, daily cap, 6 scans per pass per 10 min);
- the stamp goes to the real owner's card, so a copied pass mostly *gives* the owner stamps.

It's not acceptable for **rewards**. A copied pass could spend the owner's reward, so they lose something real, and the café pays out to the wrong person.

What makes something safe to redeem is proof that the person at the counter **is** the card owner, or at least holds their phone, at that moment. The app code gives this because it's issued live to a signed-in device and works once.

## 2. Options

| | Option | Proves | Counter friction | Website work | Backend / app work | Verdict |
|---|---|---|---|---|---|---|
| A | **App code (current)** | signed-in device, now | customer opens app | none | none | **Keep as the default.** |
| B | Rotate the Wallet barcode after every scan (pass update via APNs) | nothing new | none | none | pass web service | **Not enough on its own.** Updates are best-effort and can be delayed or off. A copied pass carries the same auth token, so the copy gets the new barcode too. |
| C | **Customer reward PIN** (app session's proposal): 4 digits set in the app, typed by staff after a Wallet scan, hashed, 5 tries then a 15-min lock | something the customer knows | customer says or types 4 digits | PIN pad on the result sheet (typed by the customer on the counter phone, not read aloud); `pin_required`, `pin_locked` states | PIN storage, attempts, opt-in per café | **Workable fallback.** It's weak if it's said aloud in a queue or shoulder-surfed, so the pad should be handed to the customer. Combine it with D. |
| D | **Detect and undo** (app session's proposal): push after every Wallet redemption, one-tap "this wasn't me" reverses it and rotates the pass, at most 1 Wallet redemption per card per day | limits and reveals abuse | none | show "the customer will be notified" | push, reversal by customer, rotation | **Yes, as a safety net under C or E,** not on its own. |
| E | **Approve on the phone:** a Wallet scan with a reward ready sends the customer a push ("Halfway Coffee: redeem Any drink?"), they tap approve, and the scanner continues | signed-in device, now | one tap on a notification, no app hunting | "waiting for the customer to approve…" state, polling `loyalty_token_status`-style, 60 s timeout, fallback to the app code | new request/approve functions, push category with action | **Recommended next step.** It's as strong as the app code with less friction, and works for everyone who has notifications on. |
| F | NFC / Apple VAS (tap the phone) | device possession | tap | **impossible from a web page on iPhone** (no Web NFC) | Apple NFC pass entitlement (application to Apple), VAS-capable reader | **No.** It needs hardware and a native app, which goes against "no specialist hardware" and "the website is the only scanner". Verify with Apple only if hardware is ever considered. |

## 3. Recommendation

1. **Now:** no change (A). The scanner already tells staff, in one line, to ask for the app code.
2. **Next, if Abby wants Wallet-only redemption:** E (approve on the phone) as the main path, with D underneath.
   - D means notify after every Wallet redemption, a one-tap undo, and at most 1 per card per day.
3. **Fallback within E:** C (reward PIN) for customers without notifications, opt-in per café.
   - The PIN is entered by the customer on the counter phone, never said aloud.
4. **Never:** B on its own, or anything that makes a static barcode enough to redeem.

All of these keep the rule that **scanning never changes a balance by itself**. Every redemption is still a backend call with a session, an idempotency key and the permission checks.

## 4. What the website would need (for when it's approved)

- Result sheet, Wallet source with a reward ready:
  - E: "ask to approve on their phone" button → waiting state with countdown → approved / declined / timed out (fall back to "show the app code").
  - C: "customer enters PIN" → a large numeric pad, masked → `invalid_pin` (tries left), `pin_locked` (with the time).
- New messages in `service.js`, and new operations in `supabase-adapter.js` only. No page names any backend function.
- Fixtures to model both, so it can be demonstrated before the backend exists.

## 5. Open questions for Abby

- Is Wallet-only redemption worth the extra moving parts at launch, or a later improvement?
- If yes: is E alone acceptable (customers without notifications use the app code), or is the PIN needed too?
- Should any of this be per-café opt-in (the app session suggests yes), or one rule for every participating café?
