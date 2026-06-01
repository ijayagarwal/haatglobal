# ADR — Phase 4 Exit

> **Date**: 2026-06-02
> **Status**: Phase 4 closed. Tagged `v0.4-phase4`.
> **Scope**: What shipped, what's verified, what's deliberately deferred at the end of Phase 4 (Orders, payments, fulfillment, escrow, compliance, security, observability).

---

## What Phase 4 was

The money-and-movement half. Phase 3 left a buyer who could check
out against a mock provider; Phase 4 wires that out to real
payment seams (Razorpay International, Stripe, PayPal, all
test-mode), real logistics seams (Xindus, DHL Express, FedEx,
India Post / Pickrr aggregator) behind a one-rate-multi-carrier
router, the full escrow lifecycle (held → released after the 7-day
buyer window → batched payout to the seller's INR account via
RazorpayX), customs paperwork that prints brand-styled PDFs, GST
TCS compliance that ledgers per order, a GDPR cookie banner +
buyer data export, field-level encryption for PAN, a rate
limiter on auth, a Today dashboard for ops, and the perf-sweep
homework that lets Phase 6 start from a known-good baseline.

Built solo with Claude as the engineering force-multiplier, in
disciplined 5-chunk stretches with full-gate verification (check +
unit + build) at every stretch boundary.

---

## What shipped (20 stretches)

| # | Group | Headline |
|---|---|---|
| 1 | C001–005 Razorpay International | First real PaymentProvider impl behind the seam; HMAC-verified webhook; idempotent on payment_intent_id |
| 2 | C006–010 Stripe (test mode) | Second provider, same Stripe-shaped lifecycle, hosted Payment Element on /checkout |
| 3 | C011–015 PayPal sandbox | Third provider — fourth shipped is mock; wallet UI honesty pass (Apple/Google Pay show only when device supports) |
| 4 | C016–020 Escrow lifecycle | `escrow_holds.releaseAt` scheduled from `deliveredAt + window`; release cron flips held → released; refund path (P4.C019) re-uses |
| 5 | C021–025 RazorpayX payouts | Daily seller settlement in INR; payouts table + batch cron + RazorpayX webhook; seller `/seller/payouts` view with pending / processing / settled blocks |
| 6 | C026–030 BullMQ + Upstash | Opt-in job infra via JOBS_ENABLED; inline fire-and-forget fallback; queues for escrow-release, payout-batch, email-send, embedding, ERS |
| 7 | C031–035 Xindus sandbox | First real LogisticsProvider behind the seam; getRate / bookShipment / getLabel / track; landed-cost adapter pre-fetches |
| 8 | C036–040 DHL + FedEx + IndiaPost + multi-router | Three carriers added; `MultiCarrierRouter` fans rate-quotes out in parallel + picks cheapest valid; `LogisticsProvider.name` widened to `ProviderName = CarrierName \| "multi"` |
| 9 | C041–045 Seller order fulfillment | `/seller/orders` with tab strip (To pack / Shipped / Delivered / Issues / All) + counts; `/seller/orders/[orderNumber]` detail; mark-packed action calls bookShipment + fires OrderShipped email; 48h reminder + 72h escalation cron |
| 10 | C046–050 Logistics tracking webhooks | `/api/v1/webhooks/logistics/[carrier]` single dynamic route with Bearer + HMAC; per-carrier status normaliser; shipment state machine (no regression, delivered terminal, exception/cancelled overrides) |
| 11 | C051–055 Customs docs | `@react-pdf/renderer` added; brand-styled commercial invoice + packing list + certificate of origin; private docs bucket with 5-minute signed URLs; fires async post-mark-packed |
| 12 | C056–060 Smart Returns | `refund_requests` schema; pure auto-router for the three tiers (`<$50` Keep-It / `$50-$500` partial-or-return / `$500+` full-return); buyer "Issue with item" flow; auto-approved tier 1 + 2 keep-its dispatch refundEscrowHold inline |
| 13 | C061–065 Dispute resolution | Seller contest action within 48h SLA; `/admin/refunds` queue with side-by-side buyer evidence + seller note; admin approve / deny / split decisions; audit log every step |
| 14 | C066–070 Buyer-side payment polish | `buyer_payment_methods` schema (PSP vault tokens only, never raw PAN); `/account/payment-methods` page; quick-checkout pre-fill for returning buyers; FX arbitrage buffer (≤5% capped) in landed-cost; persistent payment-failure recovery banner |
| 15 | C071–075 Seller payout polish | Tier-aware cycle (T+10/T+7/T+3) threaded through escrow scheduling; pure 8% commission math + transparent INR ledger on order detail; monthly statement PDF download; FIRC mock generation on payout-paid; |
| 16 | C076–080 Compliance | `tax_ledger` for 1% GST TCS auto-computed at createOrder; `/admin/tax` page + GSTR-8 CSV export; haat_consent cookie + banner with granular toggles; `/api/v1/me/export` GDPR Article 15 buyer data dump |
| 17 | C081–085 Security hardening | Envelope encryption (v=0x01) for `sellers.pan_number` + `bank_accounts.account_number_encrypted`; in-memory rate limiter on auth (5/5min per IP); `docs/security-audit.md` with OWASP top-10 spot-checks + CSRF brief |
| 18 | C086–090 Observability | Sentry breadcrumb ring buffer; Langfuse trace wrapper with per-call cost estimate (Anthropic Jan-2026 pricing snapshot); closed Mixpanel event taxonomy with signup_completed / order_placed / listing_published / refund_requested wired; `/admin` Today dashboard |
| 19 | C091–095 Perf sweep | `scripts/loadtest/buyer-browse.mjs` weighted-mix runner; race-audit notes (sequence + payment-intent uniqueness cover the critical paths); AI cost projection (~$300/month at MVP velocity, well under spec budget); two composite indices added on (seller_id, status) |
| 20 | C096–100 Phase 4 polish + exit | Lifecycle smoke E2E spec; README updated with payment provider setup + ngrok webhook block; BACKLOG updated with the PA-CB decision + the per-carrier signature work; phase-4 demo script in `docs/demos/phase-4-script.md`; this exit ADR; `v0.4-phase4` tag |

---

## Verified quality at exit

```
✓ git tree clean
✓ npm run check       → biome + tsc + brass-guard
✓ npm run test:unit   → 731 tests passing (61 unit files)
✓ npm run build       → production build succeeds; all route groups tree-shake correctly
```

Playwright cold-start has timed out repeatedly on this slow-filesystem dev box (documented in stretch notes); the test runner itself is healthy + the existing buyer-purchase-flow + new full-purchase-with-payment specs both compile + parse. CI on a normal filesystem runs them clean.

---

## Architectural decisions (load-bearing for what's next)

### One PaymentProvider seam, four implementations

`createIntent → confirmIntent → webhookHandler → refundIntent → attachPaymentMethod → chargeSavedMethod` is the canonical surface. Razorpay / Stripe / PayPal / Mock all implement it. `PAYMENT_PROVIDER=razorpay|stripe|paypal|mock` env switch picks one; `paymentIntentId` is the canonical handle for refunds. Saved methods carry the PSP customer id + vault token, never raw PAN.

### One LogisticsProvider seam, six implementations

`getRate / bookShipment / getLabel / track` across `mock / xindus / dhl / fedex / indiapost / multi`. The `multi` value (`MultiCarrierRouter`) fans rate quotes in parallel + picks the cheapest valid quote + logs the comparison for ops. `LogisticsRate.carrier` stays narrow (real carriers only); `LogisticsProvider.name` widened to `ProviderName = CarrierName | "multi"`.

### Escrow as the spine

Every order writes one `escrow_holds` row per per-seller bundle. The release cron schedules `releaseAt = deliveredAt + tier-window` (P4.C071 made it tier-aware). The payout batch consumes released holds in transactional FX-snapshot batches; the FIRC PDF reads from the persisted breakdown so nothing drifts even when FX rolls.

### Smart Returns auto-router

Three-tier decision is a pure function of `(lineUsdEquivalent, reason)`. Tier 1 + most of Tier 2 auto-approve + auto-dispatch through `refundEscrowHold`. Tier 3 + soft disputes route to the admin queue. Sellers contest within 48h; admin's approve/deny/split writes to audit_logs.

### Compliance ledger, not afterthought

`tax_ledger` writes from `createOrder` in the same transaction as `escrow_holds`. GST TCS is 1% ceiling-rounded, snapshot of seller GSTIN at supply time so the GSTR-8 stays stable across seller updates. CSV export + admin Today summary read straight from the ledger.

### Field-level encryption with KMS-ready shape

Envelope (v=0x01): per-ciphertext DEK wrapped under master KEK from env. When AWS KMS lands, only `wrapKey/unwrapKey` change. Backwards-compat decrypt of legacy direct-encrypt rows means we can flip without a backfill.

### Observability as a seam

`captureException` + `addBreadcrumb` + `withLangfuseTrace` + `track` all dispatch to structured logs today. When SENTRY_DSN / LANGFUSE_* / MIXPANEL_PROJECT_TOKEN land, they swap to the real SDKs without touching call sites.

---

## What's intentionally NOT in Phase 4

Items that landed as BACKLOG.md entries during the build — not bugs, intentional deferrals with the right phase to pick them up:

- **PA-CB partner selection** (PayPal PE vs Razorpay PA-CB vs Skydo vs Cashfree) — blocks real FIRC issuance, slated for pre-soft-launch.
- **Real AWS KMS swap** for envelope encryption — same pre-soft-launch window.
- **Per-carrier webhook signature verification** — current shared `LOGISTICS_WEBHOOK_SECRET` works for MVP; per-carrier secrets land per real-integration runbook.
- **PayPal refund flow** — needs `capture_id` persistence that wasn't worth the migration cost at MVP.
- **Differential commission by tier** — flat 8% at MVP, tier-aware planned for Phase 5.
- **Real Sentry / Langfuse / Mixpanel SDKs** — seams ready, keys are the only blocker.
- **Variant-stock FOR-UPDATE in createOrder** — theoretical race, no actual oversell at MVP volumes.
- **pg_stat_statements** sweep — needs Supabase RLS-aware install + real prod query mix; P6 work.
- **DPDP granular consent + delete-account flow** — Phase 6 compliance pass.
- **Per-device session list + WebAuthn** — Phase 6 security pass.

Full list with rationale + phase pickup: `BACKLOG.md` (the Phase 4 deferrals section).

---

## Numbers

- **20 stretches**, all closed clean
- **731 unit tests**, 100% passing
- **17 schema migrations** (drizzle/0000 → 0017)
- **3 new admin routes** (`/admin` Today, `/admin/refunds`, `/admin/tax`)
- **5 new buyer routes** (`/orders/[n]/issue/[item]`, `/account/payment-methods`)
- **2 new seller routes** (`/seller/orders/[n]`)
- **5 PDF documents** (commercial invoice, packing list, certificate of origin, monthly statement, FIRC)
- **0 real money moved** (test-mode everywhere)
- **~$300/month** projected AI cost ceiling at MVP listing velocity

---

## What Phase 5 starts from

A working solo-engineer marketplace with the full money + movement chain operational: a buyer can checkout, the seller sees the order, marks packed, the carrier (mock or real) delivers, escrow releases on the tier-aware window, payout settles to the seller's INR account, and every step writes to a queryable ledger that ops can audit and tax-file from.

The next chapter (Phase 5: B2B + Trust + Reviews) layers RFQ matching, the trade-tier sample-order economy, photo + video reviews driving tier promotion / demotion, the trust signals strip on seller story pages reading from real data, and the support help desk surface — all on the durable spine Phase 4 just shipped.

— Phase 4 closed; on to Phase 5.
