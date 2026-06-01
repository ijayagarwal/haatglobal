# Phase 4 demo script — orders, payments, fulfillment

Plan reference: P4.C099. The Build Spec calls for a 90-second
screen recording of the golden path. The environment this repo
ships from can't record video, so this file is the *script* the
recording would follow — anyone with a working `npm run dev` can
play it back end-to-end on their own machine.

Total time at a brisk pace: ~3 minutes.

## Setup (run once)

```sh
cp .env.example .env.local        # fill the [NOW] block
npm install
npm run db:migrate
npm run db:seed:phase2            # 3 sellers + 12 products
npm run dev                       # http://localhost:3000
```

`PAYMENT_PROVIDER=mock` and `LOGISTICS_PROVIDER=mock` are the
defaults — no third-party signup required for the demo.

## Act 1 — Buyer purchase (0:00 - 0:45)

1. Land on `/`. Hero copy + GI Treasures strip + From-the-haat
   row render. (5s)
2. Click into a published product card (e.g. the Banarasi shawl).
   Product page renders with the artisan card + GI stamp + landed
   price block (sage "Shipping & duties included" pill). The price
   shows the buyer's auto-detected currency. (10s)
3. Pick a variant → "Bring this home." Cart drawer slides in,
   showing the line. (5s)
4. Click "Checkout · $X" → `/checkout`. Address form pre-fills
   country from cookie; the right column shows a live landed-cost
   summary. Toggle the country once to demonstrate the FX-aware
   recalc. (10s)
5. Pay with the mock test card `4242 4242 4242 4242`. Mock provider
   simulates 600-1200ms latency, returns success, `createOrder`
   fires transactionally, the buyer lands on `/orders/HAT-2026-XXXXXX`
   with the "Thank you, {firstName}." confirmation. (15s)

## Act 2 — Seller fulfillment (0:45 - 1:30)

1. Sign in as the seller whose bundle the buyer just bought
   (Priya Sharma from the seed). Land on `/seller`. (5s)
2. Visit `/seller/orders`. The new order appears in the "To pack"
   tab with the order number, ship-to country, and item count. (5s)
3. Click into the order. The detail page shows buyer ship-to + a
   "Mark packed" CTA in the actions panel + the INR ledger
   (gross / haat fee 8% / net). (10s)
4. Click "Mark packed". The mock logistics provider returns an
   AWB + label URL; the shipment row flips to `packed`, the
   buyer's `OrderShipped` email queues, customs docs fire
   asynchronously. (10s)
5. Refresh — the "Customs docs" card now shows three signed-URL
   download links: commercial invoice, packing list, certificate
   of origin. Click one to verify the PDF renders. (10s)
6. Visit `/seller/payouts` — the bottom card shows the monthly
   statement download form. Click "Download PDF" for the current
   month → A4 ledger with the order's gross/fee/net lines. (5s)

## Act 3 — Lifecycle automation (1:30 - 2:30)

In a separate terminal:

```sh
# 1. Simulate the carrier delivering the package
curl -X POST http://localhost:3000/api/v1/webhooks/logistics/mock \
  -H "content-type: application/json" \
  -d '{"awb":"MOCK1234","events":[{"at":"2026-06-01T18:00:00Z","status":"delivered","location":"Brooklyn"}]}'

# 2. Run the escrow-release cron (would normally fire hourly)
curl -X POST http://localhost:3000/api/v1/cron/escrow-release

# 3. Run the payouts-batch cron (would normally fire daily at 02:00 IST)
curl -X POST http://localhost:3000/api/v1/cron/payouts-batch

# 4. Run the pack-reminders cron (hourly)
curl -X POST http://localhost:3000/api/v1/cron/pack-reminders
```

Back in the browser:

1. Refresh `/orders/HAT-2026-XXXXXX` — the tracking timeline now
   shows Delivered, the buyer's OrderDelivered email queues. (5s)
2. Refresh `/seller/payouts` — the payout appears in the
   "Processing" section, or "Settled" with a UTR + FIRC link if
   the simulated RazorpayX webhook also fired (run the
   `/api/v1/webhooks/razorpayx` simulation per the runbook). (10s)
3. Visit `/admin` → Today dashboard shows the day's orders, signups,
   TCS accrued, refund queue depth. (10s)

## Act 4 — Buyer-side refund (2:30 - 3:00)

1. As the buyer, visit `/orders/HAT-2026-XXXXXX` and click
   "Issue with item" on the delivered line. (5s)
2. Pick "Damaged in transit" + add a note. Submit. (5s)
3. The Smart Returns router routes Tier 1 ($30 item) →
   Keep-It-Refund, auto-approves, dispatches the refund through
   the mock provider, and shows the buyer "Refund on its way."
   inline. (10s)
4. As the seller, visit `/seller/orders/HAT-2026-XXXXXX` — the
   refund-request card surfaces with the buyer's note + a
   "Contest this refund" form (only when within the 48h SLA
   window). (10s)

## What this demo proves end-to-end

- Buyer ↔ seller multi-party orchestration via escrow
- Tier-aware payout cycle (T+10/T+7/T+3) — visible in
  `/seller/payouts` intro copy
- 1% GST TCS auto-computed at order time (visible in
  `/admin/tax`)
- Cookie consent flow on first storefront visit (`haat_consent`
  cookie); rate limiter on signup/login (`/login` floods
  brand-voice 429 after 5 attempts)
- Field-level encryption: `sellers.pan_number` is ciphertext at
  rest (`psql` → `SELECT pan_number FROM sellers LIMIT 1` → base64
  envelope)
- Customs docs (commercial invoice / packing list / CoO) all
  brand-styled and signed-URL-private
- Buyer GDPR data-export at `/account/security` → "Download my
  data" downloads a JSON blob with everything we hold

## Things this demo deliberately doesn't show

- Real payment providers (Razorpay/Stripe/PayPal) — works the
  same way but needs the dashboard webhook URL via ngrok per the
  README
- Real carriers (DHL/FedEx/India Post/Xindus) — same swap, same
  ngrok pattern
- B2B flow (Phase 5)
- Reviews (Phase 5)
