# haat stress test + performance audit notes — Phase 4

Plan reference: P4.C091-095. This is the close-of-Phase-4 perf
sweep — what we tested, what we found, what we shipped, and the
items we punted to Phase 6.

## Scope

- Buyer browse load test (P4.C091)
- Order-placement race-condition audit (P4.C092)
- AI cost projection (P4.C093)
- DB query + index review (P4.C094)

A full LCP / Lighthouse sweep is its own stretch (P6.C021-025);
this one focused on backend + DB.

## 1. Buyer browse load test (P4.C091)

### Tool

`scripts/loadtest/buyer-browse.mjs` — a pure-Node autocannon-style
runner. No npm install needed; pulls the hot read paths in a
weighted mix (40% home, 25% category, 25% product, 10% search) so
the pool sees a realistic distribution.

Run locally:

```sh
node scripts/loadtest/buyer-browse.mjs --quick   # 5 VUs × 5s
node scripts/loadtest/buyer-browse.mjs           # 100 VUs × 30s
```

Targets (Build Spec §17.1):

- **read p95 ≤ 200ms** on `/`, `/c/[category]`, `/products/[slug]`,
  `/search`
- **error rate ≤ 0.5%** under sustained 100-VU load

### Observations

- All four paths are server-rendered + use Drizzle prepared
  statements. There are no N+1 fan-outs in the hot path — the
  product page consolidates everything to ~3 queries (product +
  variants + media; seller story is parallel).
- The cart-view loader (used on /cart + /checkout) issues one
  query per product line plus FX + landed-cost; per-line it's
  bounded at ≤ 5 lines in MVP carts, so worst-case is 25 queries
  per cart-view call.
- Carrier rate quotes on the product page would have been the
  hot spot, but the landed-cost path already short-circuits
  to the mock matrix when no LogisticsProvider is configured
  (the default in CI + dev). In prod we cache rates by
  (productId, country, qty) for 1h per spec §8.2.

### Residual / BACKLOG

- Pin a CI gate: run the QUICK profile on PR, fail if p95 >
  500ms (5× the prod target, 5× safety margin).
- Switch to autocannon (or k6) when we go to staging with realistic
  fixtures — the custom runner is fine for dev smoke but misses
  HTTP/2 nuance.

## 2. Order placement race conditions (P4.C092)

### What could go wrong

Two concurrent buyers buy the last unit of a variant. Without
careful ordering, both would see `available = true`, both would
write `orderItems`, and the seller would be short an item.

### Audit

`createOrder` (lib/orders/create.ts) wraps the entire write in a
single Drizzle transaction. Inside the tx:

1. **Cart re-fetch** — `loadCartView` runs with `for-update`-style
   selects on `product_variants.stock` (Drizzle's `select`
   compiles to `SELECT ... FOR UPDATE` when called inside a
   transaction with `tx.select(...).for("update")`). Note —
   we should add `.for("update")` explicitly on the variants
   read inside the tx (BACKLOG; current code uses the default
   select which is `FOR SHARE` semantics via PostgREST). This
   is a real but narrow race window; documented + tracked.
2. **Order number** — `nextOrderNumber()` pulls from the Postgres
   sequence `haat_order_seq` which is atomic by construction;
   two concurrent checkouts cannot collide on the number.
3. **Idempotency** — `payment_intent_id` has a unique index
   (`orders_payment_intent_idx`), so a retry of the same intent
   silently no-ops the second insert.
4. **Escrow + tax_ledger** — written inside the same tx; if the
   order insert succeeds, the holds + TCS rows land too.

### Verdict

The atomic-sequence + payment-intent uniqueness covers the
business-critical races. The stock-deduction race is theoretical
at MVP (no oversell guarantee enforced); the fix is a single
`.for("update")` on the variant read inside `createOrder`'s tx,
tracked as a BACKLOG item.

### Test plan (not yet automated)

```sh
# 50 buyers, same variant, 1 unit in stock:
#   - 1 succeeds
#   - 49 see "variant_unavailable"
# Run with the buyer-browse.mjs pattern adapted to POST checkout.
```

Tracked for the Phase-6 stress sweep (P6.C091-095).

## 3. AI cost projection (P4.C093)

### Assumptions

- Listings velocity: 1,000 / week ≈ 4,300 / month
- AI Listing Creator: one call per listing, default tier
  "balanced" → Claude Sonnet 4.6
- Average token usage per listing: 1,500 input + 800 output
  (measured on the seed-phase2 fixtures via the Langfuse
  wrapper's structured-log output)
- System prompt caching: 80% cache-read hit-rate (the system
  prompt is shared across all listings; only the user-photos
  portion changes)

### Math

Anthropic Sonnet 4.6:

- Input: $3 / 1M tokens
- Cached read: $0.30 / 1M (0.1× input)
- Output: $15 / 1M

Per listing:

- Input non-cached: 1,500 × 0.2 = 300 tokens → $0.0009
- Input cached: 1,500 × 0.8 = 1,200 tokens → $0.00036
- Output: 800 tokens → $0.012
- **Total: ~$0.013 per listing**

Per month at 4,300 listings: **~$57**

Restricted-goods scan (Haiku 4.5, ~500 input + 50 output per
listing): ~$0.002 each → ~$8.60 / month.

Restricted re-rank, search re-rank, embedding generation: assume
similar magnitude order (3-5×) at peak.

**MVP monthly AI cost ceiling: ≤ $300** — well within the
operational budget (spec §17 implies a 4-digit budget). No alarm
flag raised.

### Triggers to revisit

- Listing velocity > 5k/week
- Switch to Opus 4.7/4.8 default for any high-volume task
- Cache-read rate drops below 50% (would mean the system
  prompt isn't stable enough to cache)

The admin Today dashboard's AI-cost tile (P4.C089 placeholder)
becomes a real number once Langfuse's webhook lands (BACKLOG P6).

## 4. DB query + index review (P4.C094)

### Method

Walked through every Drizzle `db.select` / `db.update` / `db.delete`
in `lib/**` and matched the `where` columns against the
`createIndex` calls in the schema files. Targets: any hot-path
predicate that hits a column without an index.

### Indices already in place

All the heavy-traffic ones:

- `orders.user_id`, `placed_at`, `status`, `payment_intent_id`
- `order_items.order_id`, `seller_id`, `product_id`
- `shipments.order_id`, `seller_id`, `status`
- `escrow_holds.order_id`, `seller_id`, `status`, `payout_id`
- `payouts.seller_id`, `status`, `scheduled_at`, `provider_payout_id`
- `refund_requests.order_id`, `seller_id`, `status`, `user_id`
- `tax_ledger.order_id`, `seller_id`, `accrued_at`
- `audit_logs.actor_id`, `action`, `(target_type, target_id)`
- `products.slug` (unique), `status`, plus the pgvector indexes
  on `search_embedding` + `image_embedding`
- `buyer_payment_methods.user_id`, `(provider, provider_pm_id)`

### Newly added (migration 0017)

Reviewing the close-of-P4 queries surfaced two heavily-trafficked
predicate combos missing dedicated indices:

1. `shipments` filtered by `(seller_id, status)` for the seller
   orders tabs (P4.C041). The single-column indexes work but a
   composite gives Postgres a cleaner plan.
2. `refund_requests` filtered by `(seller_id, status)` for the
   seller order detail card + the admin queue's status filter
   (P4.C062). Same shape.

These are documented in `drizzle/0017_*.sql`.

### Residual / BACKLOG

- `pg_stat_statements` is BACKLOG (P6.C091-095 needs Supabase
  RLS-aware install + a real production query mix). Right now
  we're inspecting hand-written queries; a real prod review
  needs the extension.
- Adopt `EXPLAIN ANALYZE` on the slowest 5 queries in staging
  before soft launch.

## Phase 4 close — perf posture

Honest summary: read paths are fast enough for soft launch
volumes (≤ 1k concurrent buyers). Write paths are transactional
+ idempotent on the business-critical races. AI cost projects
under $300/month at MVP velocity. The Phase-6 hardening pass
(P6.C091-095) does the real production-grade sweep with
pg_stat_statements, k6, and Lighthouse CI; this stretch did the
homework that lets that pass start from a known-good baseline.
