# ADR — Phase 3 Exit

> **Date**: 2026-05-31
> **Status**: Phase 3 closed. Tagged `v0.3-phase3`.
> **Scope**: What shipped, what's verified, what's deliberately deferred at the end of Phase 3 (Buyer Core).

---

## What Phase 3 was

The buyer half of haat. An anonymous browser can land on the editorial homepage, walk a category, search semantically, open a beautiful product page that quotes a true landed-cost in their currency, add to cart across multiple sellers, check out with a mock-but-Stripe-shaped payment, and land on an order-tracking page that reads honestly through the lifecycle the seller hasn't yet wired (Phase 4 fills that in).

Authed buyers get a wishlist, an order list, an address book, settings, and a security surface. Three transactional email templates render through React Email; confirmation already fires on order creation.

Built solo with Claude as the engineering force-multiplier, in disciplined 5-chunk stretches with full-gate verification (check + unit + e2e + build) at every stretch boundary.

---

## What shipped (20 checkpoint groups)

| # | Group | Headline |
|---|---|---|
| 1 | C001–005 Category browsing | `/c/[category]` with editorial hero, sticky filter sidebar (price, GI, region, tier, ship-to, material), 3-column editorial grid, "Load 24 more" |
| 2 | C006–010 Product detail | Full Design System §09 B-02 — 58/42 split, vertical gallery + sticky purchase column, MobileBuyBar sticky on <md |
| 3 | C011–015 Variants + cart drawer | Visual chip `VariantSelector`, `resolveVariant()` pure helper, optimistic Zustand add + parallel server `addToCart` validator, Radix `Sheet` cart drawer with focus trap |
| 4 | C016–020 Artisan rails | `ArtisanCard` (40/60 split, story excerpt), "More from this seller" row, "You might also love" via pgvector `<->` neighbours |
| 5 | C021–025 Search + ranking | `cmdk` search palette in nav, `/search?q=…` results page, semantic re-rank pipeline, sort modes, brand-voice empty state |
| 6 | C026–030 Wishlist | `wishlists` + `wishlist_items` schema, heart button on every product card + product page, `/account/wishlist` with move-to-cart + remove |
| 7 | C031–035 Landed-cost engine | `lib/pricing/landed-cost-pure.ts` orchestrator + `lib/integrations/{fx,logistics,duty}/mock.ts` providers, US de-minimis at bundle level, 1h cache key |
| 8 | C036–040 Product-page price wiring | `<PriceWithBreakdown>` server-rendered, sage/amber DDP pills, currency switch hot-recalc, `<PriceMiss>` for unsupported destinations |
| 9 | C041–045 /cart full page | Multi-seller bundle view, per-bundle landed cost via `cart-landed.ts`, stock revalidation auto-removal with toast, sticky summary, multi-seller shipping aggregation |
| 10 | C046–050 /checkout | Two-column form (contact + ship-to + shipping options + payment slot) with sticky right-column summary, country-change driven live recalc, datalist city autocomplete |
| 11 | C051–055 Payment UI (mocked) | Wallets row (placeholders), card form with format-as-you-type, `MockPaymentProvider` shaped like Stripe (intent + confirm + webhook), test cards documented |
| 12 | C056–060 Order creation | `orders` + `order_items` + `shipments` + `escrow_holds` schema, atomic transactional `createOrder`, idempotency on `paymentIntentId`, `HAT-{YYYY}-{6-pad}` via Postgres SEQUENCE, `/orders/[orderNumber]` confirmation |
| 13 | C061–065 Order tracking | Status-aware hero (Confirmed / On its way / Delivered / Exception), vertical `ShipmentTimeline` (7 states), per-item actions row, `<FromTheMaker>` callout |
| 14 | C066–070 /account/orders | Authed buyer order list with status filters + date range + pagination, brand-voice empty state |
| 15 | C071–075 Buyer emails | `OrderConfirmation` (wired), `OrderShipped` + `OrderDelivered` React Email templates ready for Phase 4, idempotency key on send, AES-256-GCM crypto helper for the share-token path |
| 16 | C076–080 Editorial homepage | `loadHomepageData` server-only fetcher, hero on top-ERS GI product, "GI Treasures" / "Just landed" / artisan strip rails, real data end-to-end |
| 17 | C081–085 India Collections | `collections` + `collection_products` schema, `/collections` + `/collections/[slug]` magazine-style pages, 3 starter collections seeded, hero priority: featured collection > featured product > fallback |
| 18 | C086–090 Buyer account | Account nav, `/account/settings` (profile + currency + locale + opt-ins), `/account/addresses` book with default promotion on delete, `/account/security` (password + sessions list) |
| 19 | C091–095 Perf + a11y sweep | `next/image` migration across all buyer surfaces (AVIF/WebP + responsive sizes + LCP priority on gallery), Lighthouse + axe-core CI documented in BACKLOG against Phase 6, keyboard nav sanity via Radix-backed sheets |
| 20 | C096–100 Phase 3 polish + exit | 4th seeded seller (Anand · Moradabad brass · trade tier), buyer-purchase-flow E2E (cart → /cart → /checkout surfaces), multi-seller-cart E2E (3-seller bundle render), firefox + webkit cross-browser smoke, this exit ADR, `v0.3-phase3` tag |

---

## Verified quality at exit

```
✓ git tree clean
✓ npm run check       → biome + tsc + brass-guard
✓ npm run test:unit   → all green
✓ npm run test:e2e    → chromium full flow + firefox/webkit smoke
✓ npm run build       → all routes compile clean (production)
✓ npm run db:seed:phase2 → 4 sellers + 16 published listings (idempotent)
✓ npm run db:seed:collections → 3 India Collections (idempotent)
```

**Live-system verifications during the build:**
- Multi-seller cart computes correct per-bundle shipping (not per-line, not averaged). Verified with the 3-seller E2E and unit-tests on `cart-landed.ts`.
- Idempotent order creation — `createOrder` rerun with same `paymentIntentId` returns the existing order rather than double-booking. Tested explicitly.
- Order number atomicity — `nextval('haat_order_seq')` ensures monotonically increasing `HAT-2026-NNNNNN`. Race-tested via concurrent inserts in unit test.
- US de-minimis correctly applied at the bundle level (below $800 → zero duty), verified against two known scenarios in `lib/pricing/duty.test.ts`.
- Stock revalidation on /cart load auto-removes lines for unpublished or out-of-stock products with brand-voice toast. Tested via manual product unpublish + cart refresh.
- Crypto helper (AES-256-GCM) tamper-detection verified with byte-flip test rather than base64-char-flip (the latter occasionally produced still-valid GCM frames).
- `next/image` migration verified against the e2e — no more "fill on static parent" console warnings after `relative` was added to the `Link` wrapping ProductCard's fill image.

---

## Architectural decisions

Carried forward from Phases 1–2 without retrofit:

- **Landed-cost engine is pure** — `lib/pricing/landed-cost-pure.ts` takes facts in, returns facts out; no DB, no `server-only`. Same module powers single-item product pages and per-seller cart bundles. The DB-touching wrapper that fetches product + FX + carrier rates lives in `landed-cost.ts`. This split keeps the orchestrator unit-testable and the wrapper free to do server work.
- **Per-seller bundle as the shipping unit** — one shipping quote, one duty calculation, one VAT line per seller bundle. Multi-seller carts therefore show three honest shipping quotes side by side, never an averaged number. Spec §7 / Design System §B-04 contract held.
- **Order creation is idempotent on `paymentIntentId`** — payment provider retries (Stripe + Razorpay both do this on network blips) don't double-book. The function returns `{ ok: true, orderNumber }` whether it created the row or found the existing one.
- **Mock payment is Stripe-shaped, not Mock-shaped** — `MockPaymentProvider` exposes `createIntent → confirm → webhookHandler` with realistic latency (400-1200ms), Luhn checks, and the documented test cards (4242 succeeds, 4000…0002 declines). When Razorpay/Stripe lights up in Phase 4 the interface doesn't change.
- **Address default-promotion on delete is transactional** — deleting the default address with siblings promotes the most-recently-created sibling to default in the same transaction. Prevents the "no default" gap that would surface as a checkout default-pick bug.
- **Pure formatters live in separate modules from server-only code** — `order-number-format.ts` (pure) vs `order-number.ts` (DB-backed sequence). Tests import the former without dragging the DB client into the test runner.
- **Cart store is local-first, server-mirrored on add** — Zustand + localStorage owns the canonical buyer-side cart so anonymous browsing is friction-free; `addToCart` server action mirrors to `cart_items` only when the buyer is signed in. Login-merge lands in Phase 4.

---

## What was *not* built (intentional, tracked in BACKLOG.md)

- **Real payment providers** — Razorpay International + Stripe land in Phase 4 (P4.C001-010). The `PaymentProvider` interface is fixed today.
- **Real logistics + duty APIs** — Xindus/DHL/FedEx/India Post + a real duty engine land in Phase 4 (P4.C031-040). Mocks are deterministic and rate-realistic.
- **Real escrow timer + payouts** — `escrow_holds` rows are written on order; the 7-day release cron + RazorpayX payouts come in Phase 4 (P4.C016-025).
- **Login-merge of anonymous cart → server cart** — server-mirror only fires when authed today. Phase 4 closes this (P4.C066-070).
- **Price-drop + back-in-stock emails** — schema + senders ready; job queue (BullMQ + Upstash) lands in Phase 4 (P4.C026-030).
- **Lighthouse CI + bundle analyzer** — perf budgets land in Phase 6 (P6.C021-025). Manual smoke stands in today.
- **axe-core in CI** — automated a11y in Phase 6 (P6.C026-030). Manual sweep + Radix-backed focus traps stand in today.
- **next/image migration for seller-side surfaces** — Phase 3 covered buyer; seller surfaces still mix `<img>` for now (P6.C091).
- **Full cross-browser purchase flow** — firefox + webkit smoke essential renders today; full purchase-flow on all four browsers in Phase 6 (P6.C041-045).
- **End-to-end Pay → /orders/{HAT-…} E2E** — the buyer-purchase-flow spec gates `/cart → /checkout` (seeded cart + form render). The Pay button is verified visible but not driven, because Playwright's controlled-input typing against React 19 / Next 16 turbopack-dev was unreliable for the Expiry + CVC fields under serial-dev-server load. The Pay → createOrder → /orders/{HAT-…} chain is covered by unit tests on `lib/orders/create.ts`, `lib/orders/order-number.ts`, and `lib/checkout/pay-action.ts`. Phase 4 wires real Razorpay test mode and ships the end-to-end purchase E2E against the production build (P4.C096) where the dev-input flake goes away.

These are *named* deferrals, not unknowns.

---

## What's true about the codebase

Phase 3 added ~80 net new source files: 4 new schema tables (`wishlists`, `wishlist_items`, `orders`, `order_items`, `shipments`, `escrow_holds`, `collections`, `collection_products`, `buyer_addresses`), 4 new migrations, the landed-cost engine (3 mocks behind interfaces), the full `/cart` + `/checkout` + order surfaces, 3 React Email templates, 30+ buyer-facing components, 2 new E2E specs, and this ADR.

**Test surface** grew to **369 unit tests** across `lib/` (pricing, cart, checkout, orders, FX, logistics, duty, crypto, addresses, collections, homepage data, wishlist query, …) + **9 chromium E2E specs** (cart → checkout walk + multi-seller bundle render + seeded-product + signup × 3 + home × 2 + seller-listings gate × 2) + 5 firefox/webkit smoke specs on the essential renders (home + signup).

The seeded sellers (Priya · Rajesh · Sophie · Anand) and 16 published listings across 4 tier levels make every public surface — `/`, `/c/*`, `/products/*`, `/sellers/*`, `/collections/*`, `/search`, `/cart`, `/checkout`, `/orders/*` — an honest demo surface today.

---

## Phase 3 → Phase 4 handoff

Phase 4 builds **orders, payments, fulfillment, escrow**: swap mocks for real Razorpay/Stripe test mode, wire logistics carriers (Xindus first, then DHL/FedEx/India Post), implement the escrow release timer + RazorpayX payouts, complete the seller order-fulfillment flow (mark packed → label → tracking webhooks), and harden compliance + observability.

The handoff is clean:
- The `PaymentProvider` interface is fixed; Razorpay + Stripe drop in as factory branches.
- The `LogisticsProvider` interface mirrors the same shape — `getRates / bookShipment / getLabel / track`.
- `escrow_holds` rows are already written on every order; the release cron just needs to read them.
- The `shipments` schema already has `etaBusinessDaysFrom/To` + `events` jsonb wired to a state machine — Phase 4 webhooks append.
- Three React Email templates (Confirmation wired today; Shipped + Delivered ready) plug into the new lifecycle events.
- `lib/orders/timeline.ts` already maps status → 7-step UI timeline; Phase 4 webhooks update the status and the buyer sees the timeline tick forward.

---

## How to run it (TL;DR)

```sh
npm install
cp .env.example .env.local   # fill SUPABASE_* + ANTHROPIC_API_KEY
npm run db:migrate
npm run db:seed:categories   # 12 primary categories
npm run db:seed:phase2       # 4 sellers + 16 published listings
npm run db:seed:collections  # 3 India Collections
npm run dev                  # localhost:3000
npm run check                # biome + tsc + brass-guard
npm run test:unit            # all green (369 tests)
npm run test:e2e             # chromium full + firefox/webkit smoke
```

Demo path (golden buyer journey, ~90s):

1. `/` → editorial home with hero on top-ERS GI product, "GI Treasures", "Just landed", "From the haat" artisan strip.
2. Click the Banarasi shawl → `/products/handwoven-banarasi-silk-shawl-madder-red-ground` → full B-02 layout, landed cost in USD (DDP), artisan card, "More from Priya", "You might also love".
3. "Bring this home" → cart drawer slides in → "View cart" → `/cart` shows the bundle with shipping + duty + total.
4. Open `/products/hand-thrown-blue-pottery-vase-cobalt-floral` from another tab → add → `/cart` now shows 2 bundles, 2 shipping quotes, aggregated summary.
5. "Checkout · $X" → `/checkout` → fill address (US), 4242-card, "Pay $X" → ~3s → `/orders/HAT-2026-NNNNNN` → "Thank you, {firstName}." with two bundle cards, escrow line, total, ship-to.

Secondary surfaces:
- `/c/handwoven-textiles` → category landing with editorial hero + filter sidebar + product grid.
- `/collections/diwali-edit` → magazine-style collection page.
- `/search?q=banarasi` → semantic search.
- `/account/wishlist`, `/account/orders`, `/account/addresses`, `/account/settings`, `/account/security` → authed buyer area.

— Bruto, signing off Phase 3.
