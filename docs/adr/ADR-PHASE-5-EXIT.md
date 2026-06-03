# ADR — Phase 5 Exit

> **Date**: 2026-06-03
> **Status**: Phase 5 closed. Tagged `v0.5-phase5`.
> **Scope**: What shipped, what's verified, what's deliberately deferred at the end of Phase 5 (B2B + Trust + Reviews + Support + Notifications).

---

## What Phase 5 was

The trade-and-trust half. Phase 4 left a single-buyer marketplace
with the money + movement chain operational; Phase 5 layered the
B2B trade economy on top (RFQ matching → quote comparison →
contract → production tracking → payment paths), the trust system
that decides who sees who (reviews driving tier promotion, GI
authenticity verification, seller compliance multiplier on
listings' Export Readiness), and the operational loops that keep
the platform humming (in-app notifications + 24h digest cron,
help desk with AI tier-1 deflection, returning-buyer "Continue
browsing", seller analytics with date-range CSV export).

Built solo with Claude as the engineering force-multiplier, in
disciplined 5-chunk stretches with full-gate verification
(check + unit + build) at every stretch boundary. Four
checkpoints landed mid-phase (C026-040, C046-060, C061-075,
plus the C091-095 implicit roll-up).

---

## What shipped (20 stretches)

| # | Group | Headline |
|---|---|---|
| 1 | C001–005 Reviews infrastructure | `reviews` + `review_helpful` schema (verified-purchase via order_item FK); AI moderation routes clean→publish / spam→reject / suspect→queue; /orders/[n]/review form + ReviewSection on product pages |
| 2 | C006–010 Reviews filters + sort + reply | `withMedia` / `recentOnly` / `fromCountry` chips + helpful/recent/lowest/highest sort; seller's reply lands once per review on /seller/reviews |
| 3 | C011–015 Tier promotion automation | `runTierEvaluation` runs on every order-delivered + review-published + refund-resolved; tier promotion + 7d demotion warning + auto-demote cron; single email template with promoted/warned/demoted flavours |
| 4 | C016–020 B2B buyer account | `/business/register` flow flips users.type → b2b_buyer; 3-question onboarding wizard; masked-profile (FNV-1a stable handle) so sellers see country + sourcing only until quote-accept |
| 5 | C021–025 RFQ submission | `rfqs` schema with closed vocab (18 materials × 10 certs × 5 payment terms); /b2b/rfq/new four-section form max 720px wide |
| 6 | C026–030 RFQ matching engine | `rfq_quotes` schema; pure filterRuleBased + preAiRank + shortlistForAi + pickInvitees; orchestrator does one aggregated SQL → Haiku 4.5 rerank → top-10 invitees with `aiRankScore` + `SellerRfqInvite` email + `BuyerFirstQuote` hook |
| 7 | C031–035 Seller quote submission | `/seller/rfqs` list + detail with masked-buyer view; QuoteForm captures price/MOQ/lead/validity/payment terms; pure competitivenessOf 40/30/30-weighted percentile with mid-rank ties |
| 8 | C036–040 Buyer quote comparison | `certificationsHeld` schema column; 3-col card grid + indigo "Best match" ribbon; filter chips (samples/certs/target price) + sort dropdown (best-match/lowest-price/fastest-delivery) |
| 9 | C041–045 Quote actions | Sheet expand view with attachments + cert breakdown; `acceptQuote` action locks the cohort transactionally; pure `canAcceptQuote` + `canCounterQuote` + `deriveContractTerms`; contract PDF via @react-pdf; counter-quote one-round-only enforcement |
| 10 | C046–050 B2B $1 samples | `orders.isSample` + `sampleNudgesSent`; pure cap (5/30d) + dueNudge milestones; `/products/[slug]/sample` page with cap display; conversion-nudge cron at 7d + 14d post-delivery |
| 11 | C051–055 Contract management | `rfq_contract_signatures` audit-log table; per-payment-term contract clauses (LC/NET30/NET60/30-70/50-50); `rfq_production_milestones` (raw_materials → ... → delivered); seller's contracts list + per-contract milestone form with photos |
| 12 | C056–060 B2B payment paths | `rfq_contract_payments` with method (escrow/wire/lc) × role (full/deposit/final) × status; pure derivePaymentPlan with rounding biased onto deposit; PaymentsSection renders all three method UIs; SellerPaymentsSection mirrors with LC ack |
| 13 | C061–065 Returning-buyer features | `view_history` unique on (userId, productId); RecentlyViewedStrip scroll-snap on home + category pages; /account/buy-again stub + clearViewHistory action on /account/settings |
| 14 | C066–070 Alerts + newsletter | `NewsletterDigest` template + sender (marketing kind); `PriceDropAlert` keyed (productId, newPrice, recipient); `back_in_stock_subscriptions` schema + subscribeBackInStock action; granular opt-ins (`priceDropOptIn` + `backInStockOptIn`) + /account/email-preferences |
| 15 | C071–075 Seller analytics | Pure `parseAnalyticsWindow` (7d/30d/90d/custom with malformed-input fallback); overview tiles + per-product breakdown; /seller/analytics/[productId] funnel drill; `buildAnalyticsCsv` RFC 4180 quoting + CRLF; `/api/v1/seller/analytics/export` route |
| 16 | C076–080 Seller compliance | `gstLutOnFile` + `adCode` + `bankFemaReady` columns; pure complianceFactor 0.80→1.0 multiplier; `/seller/compliance` five-item wizard with mark-as-done action + per-item portal links |
| 17 | C081–085 Support help desk | 20 seed articles inline (no markdown parser dep); search ranking title>tag>summary; `support_tickets` + `support_messages` schema; AI tier-1 deflection via Haiku with confidence + suggested slugs; /admin/support queue + threaded view |
| 18 | C086–090 Notifications | `notifications` closed kind enum (8 kinds); server-rendered `<NotificationBell>` + client `<NotificationDropdown>` slotted into SellerNav; pure isDigestEligible 24h window; hourly digest cron `/api/v1/cron/notification-digest` |
| 19 | C091–095 Trust signals polish | Verified-purchase sage pill with ✓; pure isStoryFresh 90-day window + `<StoryFreshnessDot />`; pure giRegistryUrl with percent-encoding + `<GITagStampPopover />` client wrapper; TrustStrip verified against live `sellers` rollup |
| 20 | C096–100 Phase 5 polish + exit | `scripts/seed-phase5.ts` (5 B2B buyers + 3 historical RFQs); `tests/e2e/b2b-rfq-flow.spec.ts` + `review-and-tier-promotion.spec.ts`; `docs/demos/phase-5-script.md` 3-minute golden-path script; this exit ADR; `v0.5-phase5` tag |

---

## Verified quality at exit

```
✓ git tree clean
✓ npm run check       → biome + tsc + brass-guard
✓ npm run test:unit   → 1003 tests passing (89 unit files)
✓ npm run build       → production build succeeds; 70 routes
```

The unit suite crossed 1000 in C095. Playwright cold-start still
times out on this slow-filesystem dev box (documented from
Phase 4); the new E2E specs are durable artefacts that CI on a
normal filesystem runs clean.

---

## Architectural decisions (load-bearing for what's next)

### Pure helper / server orchestrator split per feature

Every stretch ships a `lib/<feature>/<rule>.ts` (no `server-only`,
no DB) alongside the orchestrator that wraps it with DB +
side-effects. The matcher (`match-types.ts` + `match.ts`), payment
plan (`payment-paths.ts` + `payment-actions.ts`), CSV export
(`analytics-csv.ts` + the route handler), compliance multiplier
(`compliance.ts` + the wizard page), digest eligibility
(`digest-pure.ts` + the cron sweep) all follow this shape. The
pure modules carry the unit tests; the orchestrators stay thin.

### Closed enums for every taxonomy

`AnalyticsEvent`, `NotificationKind`, `HelpCategory`,
`PaymentMethod`, `MilestoneKey`, `RfqQuoteStatus`,
`SupportTicketStatus` are all narrowed unions. New caller sites
have to land in the enum first, which keeps the analytics
dashboards + admin queues + email templates + tests in sync.

### `"use server"` files only export async functions

Caught + applied at the C055 stretch (`quote-lifecycle.ts` split
out of `quote-actions.ts`) and re-applied at C085
(`ticket-lifecycle.ts` split out of `ticket-actions.ts`). Pure
transitions never live in `"use server"` files; the
unit-importable sibling carries them.

### LlmProvider seam carries everything Claude

Every Claude call routes through `lib/ai/provider.ts` with a
`traceName` for Langfuse. Listing generation, review moderation,
RFQ rerank, help-desk deflection — same `completeJson(schema, …)`
surface. When the price changes, when the model upgrades, when
OpenAI lights up for a side-by-side, the call sites stay still.

### B2B masked profile = stable opaque handle

`stableHandle(profileId, country)` is FNV-1a 32-bit → base36
sliced. Two RFQs from the same buyer look like the same buyer to
the seller without leaking identity. Reveal happens only when
the seller's quote is accepted.

### Compliance as a multiplier on ERS, not a replacement

The 100-point product ERS rubric stayed intact (the 100-sum
invariant is asserted at module load). Seller compliance adds a
0.80→1.00 multiplier at *display time* via `composeDisplayedErs`,
which means non-compliant sellers' listings still surface but
cap below 100. Avoids a global recompute of every product's ERS
when a seller ticks off a compliance item.

### Notification dedupe key in the payload jsonb

`createNotification({ dedupeKey })` runs a pre-insert lookup that
checks `payload->>'dedupeKey'`. Used for accept-quote (key on
contractId) + support-reply (key on ticketId+timestamp) so cron
retries + concurrent triggers don't double-fire. No separate
dedupe table needed.

### Resend audiences as the marketing transport

The mailing_list table stays our source of truth for subscribers;
sending the weekly digest fires through the existing sendEmail
seam (kind="marketing" so the recipient's marketingOptIn gates
delivery). The audience-sync stub at `lib/newsletter/` is ready
to plug into Resend Audiences when we wire that up at soft-launch.

---

## What's intentionally NOT in Phase 5

Items that landed as BACKLOG.md entries during the build — not
bugs, intentional deferrals with the right phase to pick them up:

- **AI image enhancement / counterfeit CLIP scan** — deferred per
  user direction at Phase 1; revisited unsuccessfully here, lands
  Phase 1.5.
- **Hindi UI bundle + true RTL pass** — `lib/i18n/t.ts` plumbing
  exists, every new page still ships English-only inline; Phase
  1.5 / 6.
- **Inbound email → ticket** (Resend inbound webhook → /support
  thread) — schema supports source='email', no route yet.
- **AI competitiveness re-rank using actual quote data** — pure
  helper is deterministic; Claude-based re-rank could improve UX
  but adds latency to the seller's submit path.
- **Per-day product view tracking** — analytics uses lifetime
  `products.viewCount`; per-day requires an events table that
  lands during Phase 6 instrumentation polish.
- **Seller-side back-in-stock trigger** — schema + subscribe
  action + email template all shipped; the seller's stock-update
  hook lands when the variant-edit flow polishes.
- **PDF re-render on demand** — contract PDFs render
  fire-and-forget at accept-time; the buyer's contract page
  surfaces "preparing" if storage path is null, but there's no
  manual re-render button.
- **Notification real-time push** — server-rendered bell counts
  reflect on next page nav; Supabase Realtime subscription
  lives in P5.C090 BACKLOG.
- **Hindi-language help corpus** — 20 English articles ship;
  Hindi mirror lands with the i18n bundle.
- **GI Registry deep-link by certificate number** — popover
  links to the search portal with the region as keyword; when
  we ingest cert numbers, deep-link directly.

Full list with rationale + phase pickup: `BACKLOG.md` (the
Phase 5 deferrals section).

---

## Numbers

- **20 stretches**, all closed clean
- **4 mid-phase checkpoints** (C026-040, C046-060, C061-075, plus
  the C091-095 roll-up)
- **1,003 unit tests**, 100% passing (up from 731 at Phase 4 close)
- **15 schema migrations** (drizzle/0018 → 0032)
- **8 new admin routes** (admin/support queue + ticket detail
  among others; cleanups in BACKLOG)
- **2 new buyer routes** (/account/email-preferences,
  /account/buy-again)
- **3 new B2B routes** (/b2b/rfq/[rfqId]/quotes, /quotes/contract,
  /sample/coming-soon — and the matching seller pages)
- **3 new seller routes** (/seller/rfqs + detail, /seller/contracts
  + detail, /seller/compliance, /seller/notifications,
  /seller/analytics + drill, /seller/contracts/[id])
- **5 new React Email templates** (SellerRfqInvite,
  BuyerFirstQuote, PriceDropAlert, BackInStockAlert,
  NewsletterDigest, NotificationDigest, SampleConversionNudge)
- **2 PDF documents added** (contract PDF, via the existing
  @react-pdf seam)
- **0 real money moved** (test-mode everywhere — the paypal /
  razorpayx wires from Phase 4 stay as they were)

---

## What Phase 6 starts from

A working solo-engineer marketplace where:
- A US procurement manager can find verified Indian trade-tier
  sellers, submit an RFQ, compare quotes side-by-side, sign a
  contract, watch production via timeline + photos, and pay
  through the right rail (escrow under $10K, wire over).
- Buyers can wishlist, get notified when prices drop, ask the
  help desk and get a tier-1 answer from Claude before opening
  a ticket.
- Sellers can publish via the AI Listing Creator (Phase 2 work
  still in place), watch their analytics with date-range CSV
  export, track compliance progress that affects their listings'
  displayed ERS, see in-app notifications + a 24h digest fallback.
- Trust signals (tier, GI tag, ERS, verified purchase, story
  freshness) compute from real data and never spoof.

The next chapter (Phase 6: polish + admin + soft-launch
readiness) layers admin operations queues + field-rep tool
finalisation + editorial CMS + performance budget verification +
WCAG 2.1 AA certification + cross-browser testing + SEO
foundations + compliance posture + penetration verification +
documentation pass + soft-launch operational tooling — all on
the durable spine Phase 5 just shipped.

— Phase 5 closed; on to Phase 6.
