# Payment providers — setup + swap

> **Status (2026-06):** Mock provider is the default. Razorpay International
> (test mode) and Stripe (test mode) are both wired and ready to receive
> credentials — either can be activated via `PAYMENT_PROVIDER=razorpay` or
> `PAYMENT_PROVIDER=stripe`. PayPal + Apple Pay + Google Pay land in
> P4.C011-015. RazorpayX payouts in P4.C021-025.

## Architecture (the seam, not the wires)

Every payment provider implements the `PaymentProvider` interface in
`lib/integrations/payment/types.ts`. The interface is shaped after Stripe
(PaymentIntent + clientSecret + confirm/webhook), which maps cleanly to
Razorpay's Orders / Payments / Webhooks pair.

```
lib/integrations/payment/
  types.ts        PaymentProvider interface (createIntent, confirmIntent, webhookHandler)
  index.ts        factory — getPaymentProvider() returns the active impl
  mock.ts         MockPaymentProvider (Stripe-shaped; deterministic test cards)
  razorpay.ts     RazorpayProvider (real test/live mode)
  stripe.ts       StripeProvider (real test/live mode)
```

The factory picks based on `PAYMENT_PROVIDER` env. Any UI / server-action
code that calls payments imports `getPaymentProvider()` — never a concrete
class — so a swap is a one-env-var change with no code touches in
`/checkout`, `/orders`, or anything downstream.

## Razorpay International — first-time setup

1. **Sign up for a Razorpay test account** at <https://dashboard.razorpay.com>.
   The test mode is free and produces realistic order IDs + payment IDs +
   webhook payloads, signed the same way the live system does.

2. **Generate API keys.** Dashboard → Settings → API Keys → Generate Test Key.
   Razorpay shows the key ID + secret only once on creation — copy both.
   - `rzp_test_…` → `RAZORPAY_KEY_ID` **and** `NEXT_PUBLIC_RAZORPAY_KEY_ID`
     (same value; the public copy is consumed by the Checkout widget).
   - `…` (24 chars) → `RAZORPAY_KEY_SECRET`.

3. **Configure the webhook.** Dashboard → Settings → Webhooks → Add Webhook.
   - URL: `{NEXT_PUBLIC_APP_URL}/api/v1/webhooks/razorpay`. For local
     development use [ngrok](https://ngrok.com) or
     [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/)
     to expose your `localhost:3000` over HTTPS.
   - Active events: `payment.captured`, `payment.failed`, `refund.processed`.
   - Secret: choose anything random + URL-safe; paste it into
     `RAZORPAY_WEBHOOK_SECRET`. The webhook handler HMAC-verifies every
     POST with this secret; failures return 401 + are logged.

4. **Flip the env switch.**
   ```sh
   # .env.local
   PAYMENT_PROVIDER=razorpay
   RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
   RAZORPAY_KEY_SECRET=xxxxxxxxxxxxxxxxxxxxxxxx
   RAZORPAY_WEBHOOK_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxx
   NEXT_PUBLIC_RAZORPAY_KEY_ID=rzp_test_xxxxxxxxxxxxx
   ```
   `lib/env.ts` hard-fails at boot if any of those four are empty when
   `PAYMENT_PROVIDER=razorpay` — silent misconfig isn't possible.

5. **Restart `npm run dev`.** The first request to `/checkout` swaps the
   mock card form for the Razorpay Checkout button. The address form
   surface above it is unchanged.

## Test cards (Razorpay test mode)

| Card                  | Outcome              |
| --------------------- | -------------------- |
| `4111 1111 1111 1111` | Success              |
| `5104 0600 0000 0008` | Success (Mastercard) |
| `4000 0000 0000 0002` | Card declined        |
| `4000 0000 0000 9995` | Insufficient funds   |
| `4000 0000 0000 0127` | Incorrect CVC        |
| `4000 0000 0000 0069` | Expired card         |

Any expiry in the future works; CVC can be any 3 digits.

## Switching back to the mock

Set `PAYMENT_PROVIDER=mock` and restart. The mock's deterministic test
cards (`4242 4242 4242 4242` succeeds, etc.) are documented in
`lib/integrations/payment/mock.ts`. The UI swaps back to the haat card
form automatically.

## Stripe — first-time setup

1. **Sign up for a Stripe account** at <https://dashboard.stripe.com> (or sign
   in if you already have one). The test mode is built-in — no extra app.

2. **Toggle to Test mode** in the dashboard top-right. Production keys are
   gated behind business verification + tax info; test mode keys are
   immediate.

3. **Copy the API keys.** Developers → API keys.
   - `pk_test_…` (Publishable key) → `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
   - `sk_test_…` (Secret key) → `STRIPE_SECRET_KEY`. Click "Reveal test key"
     to copy. Stripe rotates this on demand from the same screen.

4. **Configure the webhook.** Developers → Webhooks → Add endpoint.
   - URL: `{NEXT_PUBLIC_APP_URL}/api/v1/webhooks/stripe`. Use ngrok or
     cloudflared for local dev.
   - Events to listen for: `payment_intent.succeeded`,
     `payment_intent.payment_failed`, `payment_intent.canceled`.
   - Stripe shows the signing secret (`whsec_…`) on creation — copy it
     into `STRIPE_WEBHOOK_SECRET`. The handler verifies every POST with
     this secret using Stripe's HMAC-SHA256 + timestamp tolerance
     scheme (replays >5 min old are rejected as stale).

5. **Flip the env switch.**
   ```sh
   # .env.local
   PAYMENT_PROVIDER=stripe
   STRIPE_SECRET_KEY=sk_test_xxxxxxxxxxxxxxxx
   STRIPE_WEBHOOK_SECRET=whsec_xxxxxxxxxxxxxxxx
   NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_xxxxxxxxxxxxxxxx
   ```
   `lib/env.ts` hard-fails at boot if any of the three are empty when
   `PAYMENT_PROVIDER=stripe`.

6. **Restart `npm run dev`.** The first request to `/checkout` swaps the
   mock card form for the Stripe Payment Element widget.

## Stripe test cards

| Card                  | Outcome                  |
| --------------------- | ------------------------ |
| `4242 4242 4242 4242` | Success                  |
| `4000 0000 0000 9995` | Insufficient funds       |
| `4000 0000 0000 0002` | Card declined            |
| `4000 0000 0000 0341` | Attaches but always fails |
| `4000 0027 6000 3184` | 3DS authentication       |

Any future expiry works; CVC can be any 3 digits.

## Choosing between Razorpay and Stripe

Both providers ship the same `PaymentProvider` contract and the same
`/checkout` surface — picking one over the other is a deployment
decision:

- **Razorpay International**: best when the seller side settles in INR
  (haat's primary case) — direct INR settlement, low cross-border fees,
  UPI / netbanking support for India-based test buyers.
- **Stripe**: best for North American + EU buyers — broader card
  network coverage, Apple Pay / Google Pay built-in via Payment Element,
  Stripe Tax integration available later.

The A/B routing path (`STRIPE_ROUTE_PCT`) is an open route per spec for
gradual rollouts; not wired in this stretch.

## Local webhook testing without ngrok

Razorpay won't reach `localhost`. For unit-level verification, the
RazorpayProvider's `webhookHandler` is exported and tested directly in
`tests/unit/razorpay-webhook.test.ts` with HMAC fixtures. For an
integration smoke against your dev server, run:

```sh
# 1. ngrok http 3000 → copy the https URL
# 2. Set it as the Razorpay webhook URL (Dashboard → Settings → Webhooks)
# 3. Trigger a test payment via /checkout
# 4. Watch the webhook in the dashboard ("Recent Deliveries")
```

## What's NOT done in this stretch (P4.C001-005)

- **Stripe** (P4.C006-010) — `STRIPE_*` envs are reserved.
- **Apple Pay / Google Pay / PayPal** (P4.C011-015) — the wallet row on
  `/checkout` stays disabled until then.
- **RazorpayX payouts** (P4.C021-025) — seller payouts still mocked.
- **Refund flow + dispute resolution** (P4.C056-065).

Every one of these adds another impl behind the same `PaymentProvider`
interface — the surface code on `/checkout` and `/orders` doesn't change.
