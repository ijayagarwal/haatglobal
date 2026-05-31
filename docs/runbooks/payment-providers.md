# Payment providers — setup + swap

> **Status (2026-06):** Mock provider is the default. Razorpay International,
> Stripe, and PayPal are all wired (test/sandbox mode) — switch between them
> via `PAYMENT_PROVIDER`. Apple Pay + Google Pay surface automatically inside
> the active provider's UI (Stripe Payment Element + Razorpay hosted modal +
> PayPal Smart Button) — no separate haat integration needed; documented
> below. RazorpayX payouts in P4.C021-025.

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
  paypal.ts       PayPalProvider (sandbox/live mode)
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

## PayPal — first-time setup

1. **Sign up on the PayPal Developer site** at <https://developer.paypal.com>.
   You'll need a regular PayPal account first — the developer dashboard
   is layered on top of it.

2. **Create a Sandbox app.** Apps & Credentials → Sandbox → Create App.
   - Name the app (e.g. "haat-sandbox").
   - PayPal generates a Client ID and a Secret. Copy both before navigating
     away — Secret only shows once unless you regenerate.
   - Client ID → `PAYPAL_CLIENT_ID` **and** `NEXT_PUBLIC_PAYPAL_CLIENT_ID`
     (same value; the public copy is consumed by the Smart Button SDK).
   - Secret → `PAYPAL_CLIENT_SECRET`.

3. **Configure the webhook.** From the same app page → Add Webhook.
   - URL: `{NEXT_PUBLIC_APP_URL}/api/v1/webhooks/paypal`. Use ngrok or
     cloudflared for local dev.
   - Event types to subscribe to:
     - `PAYMENT.CAPTURE.COMPLETED`
     - `PAYMENT.CAPTURE.DENIED`
     - `CHECKOUT.ORDER.APPROVED`
   - PayPal returns a webhook id (`WH-…`) on save → `PAYPAL_WEBHOOK_ID`.
   - PayPal's webhook signatures are cert-based, not HMAC — the handler
     calls PayPal's `verify-webhook-signature` API with the webhook id +
     the inbound headers + the raw body. Failures return 401.

4. **Flip the env switch.**
   ```sh
   # .env.local
   PAYMENT_PROVIDER=paypal
   PAYPAL_ENV=sandbox
   PAYPAL_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   PAYPAL_CLIENT_SECRET=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   PAYPAL_WEBHOOK_ID=WH-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   NEXT_PUBLIC_PAYPAL_CLIENT_ID=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

5. **Restart `npm run dev`.** The Payment section on /checkout swaps the
   haat card form for a PayPal Smart Button. On click the buyer
   authorises in PayPal's modal (or a redirect to paypal.com if the
   browser blocks the iframe); on approval the server captures the
   payment and books the order.

## PayPal sandbox test buyer

PayPal creates a personal test buyer for every sandbox app —
Sandbox → Accounts in the developer dashboard. Default password is
shown; use that buyer to log in inside the PayPal modal.

## Apple Pay + Google Pay

You don't integrate Apple Pay or Google Pay directly — they surface
automatically inside the active provider's UI when the buyer's device
supports them:

- **Stripe Payment Element**: `automatic_payment_methods.enabled = true`
  (the haat StripeProvider sets this for every PaymentIntent) makes
  Stripe render an Apple Pay or Google Pay tab on supported devices +
  domains. Apple Pay specifically requires HTTPS + domain verification
  via a file Stripe hosts; the dashboard walks through it.
- **Razorpay Checkout**: Apple Pay + Google Pay light up automatically
  on supported devices when the merchant account has them enabled
  (Razorpay dashboard → Account & Settings → Payment Methods).
- **PayPal Smart Button**: shows a PayPal button + a Pay Later button;
  Apple Pay surfaces alongside if the merchant account is enrolled.

When `PAYMENT_PROVIDER=mock` none of those surface — the haat card
form is the only path. The wallet row at the top of the Payment
section is honest about this state.

## Choosing between Razorpay, Stripe, and PayPal

All three providers ship the same `PaymentProvider` contract and the
same `/checkout` surface — picking one over the other is a deployment
decision:

- **Razorpay International**: best when the seller side settles in INR
  (haat's primary case) — direct INR settlement, low cross-border fees,
  UPI / netbanking support for India-based test buyers.
- **Stripe**: best for North American + EU buyers — broader card
  network coverage, Apple Pay / Google Pay built-in via Payment Element,
  Stripe Tax integration available later.
- **PayPal**: best when the audience already has PayPal balances + when
  the merchant wants Pay Later (Pay in 4 / installments) as a buy-now
  option. Lower friction for one-tap returning PayPal buyers, no card
  data ever in the checkout flow.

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
