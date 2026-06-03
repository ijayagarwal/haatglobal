# haat — backlog (tracked, deferred)

Items deliberately deferred during the build, with the chunk/phase where they
should be picked up. Not bugs — conscious "later, on purpose" decisions. Items
struck through are done.

## Wishlist
- [ ] **Price-drop alerts** — when a seller lowers a published price, queue
  an email to every buyer who has the product in their wishlist. Needs the
  BullMQ + Upstash Redis stack (P4.C026-030) so the job survives restarts
  and respects rate limits. Schema is ready; the trigger sits on the
  product-update server action — add a `wishlist.price_drop` job enqueue
  + worker. → **P4.C026-030 / P5.C067**
- [ ] **Back-in-stock alerts** — same hook on variant-stock updates from
  0 → N. Same queue, same email template. → **P4.C026-030 / P5.C068**
- [ ] **Public / shareable wishlists** — gift-list-style sharing. Needs a
  consent surface (the buyer opts in per-list, not per-item) and a public
  read-only route. → **P5** (post-MVP review surface)

## Search
- [ ] **Claude semantic re-rank for /search** — Plan §P3.C023 calls for a
  top-50-from-pgvector → Haiku-4.5-scored → top-24 pipeline with aggressive
  caching. Cache wants Redis (P4.C026), which isn't in yet. `lib/buyer/search.ts`
  ships the pgvector-only path (top-100 candidates, in-memory filter +
  sort) and reports `appliedClaudeRerank: false` honestly. When Redis
  lands, wire the rerank behind a feature flag, cache by `sha256(q +
  filters + locale)`, TTL ~10 min. → **P4.C026 / P4.C027**
- [ ] **Search analytics events** — `search_executed` with `q`, filter set,
  result count, click position → Mixpanel/PostHog when instrumentation
  lands. → **P4.C088**
- [ ] **"Most loved" sort** — needs review aggregates (review count + avg
  rating per product). The sort link is rendered disabled with a "soon"
  hint; activate when reviews land. → **P5.C001-005**

## Schema housekeeping
- [ ] **`cart_items_line_idx` partial unique index** — current full unique on
  `(cart_id, product_id, variant_id)` doesn't fire when `variant_id` is NULL
  (Postgres treats multiple NULLs as distinct). `lib/cart/actions.ts` works
  around this with explicit find-then-upsert. Replace with a partial unique
  index (two indices — `WHERE variant_id IS NULL` + `WHERE variant_id IS NOT
  NULL`) so we can switch to `ON CONFLICT DO UPDATE`. → **P3.C041** (when the
  full /cart-page + login-merge path lands)

## Security / data integrity
- [ ] **/account/security active-sessions list** — Supabase's
  `auth.admin.listSessionsByUser` requires the service-role key on the
  server; the per-device sessions UI + revoke-one-session action are
  bigger than fit P3.C088's stretch. The "sign out everywhere" button
  ships now and covers the only real risk in the meantime (revoke every
  refresh token if account is suspected compromised). → **P6.C056-060**
- [ ] **auth.users FK + ON DELETE CASCADE** — `public.users.id` currently has no
  ORM-level FK to `auth.users` (Drizzle would try to manage the auth schema).
  Add a hand-written constraint/trigger so deleting an auth user purges the
  profile. Keep out of Drizzle's snapshot to avoid diff drift. → **P4.C081**
- [ ] **Apply RLS policies** — drafted in `drizzle/rls.sql`, not yet applied.
  Needed once any direct browser→Supabase reads exist (Realtime notifications).
  → **P4.C081 / P5.C090**
- [ ] **Rotate secrets before public deploy** — Supabase DB password + Anthropic
  key were shared in chat during setup; fine for local dev, rotate before any
  shared/prod environment. → pre-deploy (Phase 6)
- [ ] **Production pooler connection string** — `.env.local` uses the direct
  (5432) connection. Switch `DATABASE_URL` to the Transaction Pooler (6543,
  `?pgbouncer=true`) for serverless/Vercel. `prepare:false` already set. → deploy
- [ ] **Strict CSP with nonces** — six security headers landed in P1.C093; CSP
  itself deferred because nonce middleware + Next 16 hydration is non-trivial
  and a broken CSP is worse than none. → **P6.C056**
- [ ] **App-level rate limiting** — Supabase Auth's baseline throttles cover
  the brute-force surface today; Redis-backed limiter on auth + write endpoints
  per spec §16.1. → **P4.C082**

## Observability
- [ ] **Activate @sentry/nextjs** — install the SDK + add a real init in
  `lib/observability/capture.ts` (one-file swap; all call sites already use
  `captureException()`). Wrap next.config with `withSentryConfig` for source-map
  upload. Needs `SENTRY_DSN` + `SENTRY_AUTH_TOKEN`. → deploy / **P4.C086**
- [ ] **Pino logger** — swap the console sink in `lib/log.ts` for Pino +
  pino-pretty (dev). Interface stays the same. Add request-id correlation via
  AsyncLocalStorage in the proxy. Edge-runtime callers stay on console. →
  **P4.C086**
- [ ] **Mixpanel events** — instrument the spec §18 funnel (signup, list, buy,
  refund, RFQ) once the corresponding flows exist. → **P4.C088**

## Performance
- [ ] **Editorial homepage is dynamic, not static** — the nav/footer resolve
  currency from cookies (`cookies()` → dynamic render), so `/`, `/b2b`, `/brand`
  render per-request. Fine for MVP (product/cart pages are dynamic anyway for
  per-buyer pricing). Optimise the *editorial* pages later via Partial
  Prerendering (static shell + dynamic currency holes) OR read the footer
  picker's value client-side. → **P6.C021-025** (perf budgets)
- [ ] **Lighthouse CI** — wire a CI step that runs Lighthouse against `/`,
  `/products/[slug]`, `/c/handwoven-textiles`, `/search`, `/cart`,
  `/checkout`, `/orders/[orderNumber]` and fails on perf < 90 / a11y < 95
  / CLS > 0.1. P3.C091 moved the buyer-surface images to next/image (AVIF
  first, WebP second, `priority` on the LCP-critical product gallery +
  homepage hero); the real numbers need a runner. → **P6.C021-025**
- [ ] **Bundle analyzer pass** — Next 16 + Tailwind 4 + Radix Dialog +
  Phosphor SSR icons + Zustand should ship a small client bundle, but
  worth measuring at least once. P3.C092 deferred dynamic-import of
  SearchPalette / CartDrawer / CurrencyPicker until we have evidence
  they're worth the indirection. → **P6.C022**
- [ ] **next/image migration for seller surfaces** — P3.C091 covered every
  buyer-visible `<img>` (ProductCard, ProductGallery, ArtisanCard,
  ArtisanStrip, FromTheMaker, CartLineRow, CartDrawer, CheckoutSummary,
  /account/wishlist, /orders/[orderNumber], /sellers/[slug]). Seller-side
  photos (PhotoUploader, StoryPhotoUploader, ListingReviewForm, admin
  review queue, /seller/listings) still use raw `<img>` because they
  upload-then-display blob URLs / signed URLs that don't fit next/image's
  remote patterns cleanly. Worth a follow-up when those upload paths
  hit a real CDN. → **P6.C091**

## Accessibility
- [ ] **axe-core automated a11y** in CI — Vitest + Playwright are wired;
  axe itself isn't. P3.C093/094 stood in with a manual sweep (semantic
  HTML throughout, Radix Dialog for cart drawer + search palette =
  focus trap + ESC for free, focus-visible:outline on every interactive,
  labels + aria-labels on every form field). Automate the audit so
  regressions are caught at PR time. → **P6.C026-030**
- [ ] **Brand palette darkenings to clear AA** — P6.C027 contrast
  audit identified five token pairs under WCAG AA. Brand-sensitive,
  needs user sign-off before the palette is touched. Proposed
  darkenings (all in `docs/a11y-audit.md`):
  - `stone` `#7A7268 → #6E665B` (captions / metadata; 4.21 → ~5.0)
  - `sage`  `#6B7A5E → #5C6B4E` (verified badge; 3.95 → ~5.0)
  - `amber` `#B87A1A → #8E5A13` (warnings; 3.00 → ~5.0)
  - `brass` `#A88B5C → #8C7048` (GI Tag stamp — sacred token;
    2.86/2.69 → ~3.5 AA Large)
  After the user signs off: edit `tokens/colors.ts`, flip the five
  `it.skip` blocks in `tests/unit/a11y-contrast.test.ts` to passing,
  and remove the gap section from `docs/a11y-audit.md`.
- [ ] **NVDA / VoiceOver manual SR pass** on the production build —
  defer to P6.C091-095 soft-launch readiness pass.

## Testing
- [ ] **axe-core automated a11y** in CI — Vitest + Playwright are wired (P1.C086-090),
  but axe-core itself isn't yet. Manual a11y review still stands in. → **P6.C026-030**
- [x] ~~**env negative-path unit test**~~ — done in P1.C086 (`tests/unit/env.test.ts`)
- [ ] **Authed seller dashboard render E2E** — P1.C080 verified the auth *gate*
  (anon→login) + build, not the rendered greeting/tiles with a real seller
  session. P2.C097 covers the listings-new gate + a seeded-product public page;
  authed-seller render still pending until we hand-craft Supabase session
  cookies (or fixture-mint them via `auth.admin.createUser` + a signed JWT).
  → **P3.C097**
- [ ] **Quick AI Listing Creator full-flow E2E** — P2.C097 ships only the
  gate test, intentionally: a 5-step flow that culminates in a real Claude
  generate call would burn API tokens on every CI run (the smoke is one-shot
  via `npm run ai:smoke:listing`). Decide between (a) injecting a stub
  provider behind `lib/ai/provider.ts` via env flag and asserting the full
  draft→generate→review path against it, or (b) recording one HAR pass and
  replaying. **(a)** is cleaner. → **P6.C086**
- [ ] **AI Listing Creator p95 baseline (10 runs)** — spec §17.1 calls for
  p95 ≤ 60s, the smoke test gives one data point (~58s on Sonnet 4.6); we
  haven't run the 10-trial measurement the plan calls for. Adds ~$1 of
  Claude spend per measurement run, so deferred until before soft-launch.
  Wire as `scripts/perf-listing-creator.ts` reading from the seeded sellers'
  draft photos. → **P6.C021-025**
- [ ] **Authed buyer cart E2E** — add items via store, refresh, assert
  persistence + badge count + drawer (Phase-3 when real products exist).
  → **P3.C014 / P3.C097**
- [ ] **Listings-new `next` deep-link preservation** — the seller dashboard
  layout calls `requireSeller("/seller")` so any deeper sub-route (e.g.
  `/seller/listings/new`) loses its path when bounced to login. Either thread
  the current request path through the layout or move `requireSeller` into
  per-page checks. UX nit, low priority. → **P5.C016** (touched when B2B
  auth flow lands)

## i18n
- [ ] **Hand-formatted USD on B2B pages** — `$X.XX` via
  `(value/100).toFixed(2)` and `value.toLocaleString("en-US")` on
  `/b2b/(dashboard)/rfq/[rfqId]/contract` + `/quotes`. Replace with
  `formatCurrency(...)` from `lib/i18n/format`. Deferred from
  P6.C032 — the B2B surface ships at MVP in en-US only, so the
  visual output is correct; the i18n debt becomes load-bearing
  when Phase 2 adds non-English B2B buyers. Tracked in
  `docs/i18n-audit.md`.
- [ ] **Bulk migration of legacy JSX strings to `t()`** —
  ~1,330 candidate strings across ~216 files identified by
  `npm run check:i18n`. Migrate alongside the Hindi bundle in
  Phase 1.5. New code already routes through `t()` (enforced by
  review).
- [ ] **`dir="rtl"` switch on `<html>`** when locale changes — the
  `LOCALES.ar.dir === "rtl"` config is in place but not yet wired.
  Lands with Arabic bundle in Phase 2.

## i18n (existing items)
- [ ] **String externalisation** — `npm run check:i18n` reports 91+ candidate
  hardcoded JSX strings across surfaces. Per Phase-1 decision (user-approved),
  the *infrastructure* (`t()` + typed `en` bundle + `Intl` format) shipped now;
  full migration is incremental. New surfaces use `t()` from the start; old
  surfaces migrate as touched. The full sweep happens with the Hindi bundle
  (Phase 1.5) when the strings start mattering for translation.

## Deferred features (per spec §6 + user direction)
- [ ] **AI image processing** — background removal, quality scoring, reverse-image
  counterfeit detection. User directed: upload seller photos as-is at MVP.
  → **Phase 1.5**
- [ ] **OpenAI provider** — wire as a second LLM/embedding provider behind the
  existing abstraction for cost/load balancing. → post-MVP
- [ ] **EMBEDDING_PROVIDER swap (real provider)** — `lib/ai/embeddings/`
  ships a deterministic hash-based mock at MVP so dev/E2E get *consistent*
  semantic-search results without an OpenAI/Voyage bill. The swap is a
  one-file change: add an `OpenAiEmbeddingProvider` (or Voyage)
  implementing `EmbeddingProvider.embed/embedBatch`, register it in the
  factory branch keyed on `EMBEDDING_PROVIDER=real`, and ensure outputs
  are L2-normalised to keep the pgvector `<->` ordering (Euclidean on
  unit vectors = cosine). Then re-embed the published catalogue via a
  one-shot batch script. → Phase 3 / on-demand if search quality
  becomes a blocker.
- [ ] **WhatsApp onboarding + notifications** (AiSensy) → **Phase 1.5/2**
- [ ] **Voice listing** (Sarvam + Deepgram) → **Phase 1.5**
- [ ] **Hindi UI, then AR/FR/DE/ES** → **Phase 1.5 / Phase 2**

## Docs
- [x] ~~**ADR-001 — stack choices + version drift**~~ — done in P1.C097
  (`docs/adr/ADR-001-stack-choices.md`)
- [x] ~~**Local-dev runbook**~~ — done in P1.C098 (`docs/runbooks/local-dev.md`)
- [ ] **API reference** — generate OpenAPI from Zod schemas for public REST
  endpoints. → **P6.C068**
- [ ] **Legal pages — counsel review** — Terms, Privacy, Returns, Cookies
  shipped as drafts in **P1.5.C002** with a banner. Counsel review + final
  copy still required before any public launch. → **P6.C051**
- [ ] **`/sell/{tiers,compliance,resources}` deep pages** — `/sell` landing
  shipped as part of **P1.5.C004**; the deeper resource pages stay deferred
  until real tier/commission/compliance content exists. → **P5.C076-080**
- [ ] **`/help` corpus + AI-assist + tickets** — `/help` stub shipped in
  **P1.5.C004**. Articles + Claude assist + tickets land in Phase 5. → **P5.C081-085**

## Done in Phase 2 (kept for the audit trail)
- Seller catalogue domain — products, variants, media, categories (12 primary),
  seller_stories, pgvector + mock embeddings (P2.C001-005).
- KYC mocks behind interfaces — UIDAI Aadhaar OTP, NSDL PAN, GSTN, DGFT IEC,
  penny-drop bank verify; envelope-encrypted bank account storage; one-file
  swap to real impls via env flag (P2.C006-010, C026-030).
- Seller signup web flow — 5 steps end-to-end (account → business → identity
  → GST/IEC → bank → complete), with Aadhaar OTP delivered server-side to the
  *seller's* phone (never the rep's), audit-logged on completion, tier
  computed deterministically from row fields (P2.C011-035).
- Field-rep assisted onboarding — gated `/field-rep` surface, Aadhaar OTP
  enforcement hard-tested, every action audit-logged with rep id + IP
  (P2.C036-040).
- Seller dashboard real metrics — orders/GMV/payout/rating tiles wired,
  "Needs your attention" empty state, recent-orders table (empty until P3)
  (P2.C041-045).
- Seller story editor + public `/sellers/[slug]` artisan page — bio,
  workshop photos via Supabase Storage `story/{seller_id}/`, trust strip
  wired to live seller fields (P2.C046-050).
- AI provider abstraction + Claude wiring — Sonnet 4.6 (balanced), Opus 4.8
  (quality), Haiku 4.5 (fast); prompt caching + adaptive thinking; one-shot
  smoke via `npm run ai:smoke:listing`; Langfuse-ready trace hooks
  (P2.C051-055).
- Photo upload pipeline — drag-drop + camera capture, direct-to-Storage via
  signed URLs, drag-to-reorder with primary enforcement, no AI image
  processing (deferred Phase 1.5 per user direction) (P2.C056-060).
- AI Listing Creator (Quick) full flow — method-choice → photos → describe →
  category → generate → review → publish; RangoliLoader cycles, restricted-
  goods gate, draft persistence between steps (P2.C061-070).
- Listing publish path — slug generation, audit log, search embedding written
  on publish, public product page at `/products/[slug]` with TierBadge +
  GITagStamp + ERS pill + PriceBlock + ShareButton + QR modal (P2.C071-075).
- Embeddings + pgvector search infra — deterministic hash-based mock provider
  for dev/E2E, `EmbeddingProvider` interface for real swap, `<->` Drizzle
  helper; semantic search returns deterministic results in dev (P2.C076-080).
- Listings management surface — 8-column table with status filters, per-row
  archive/duplicate/unarchive, pagination at 25/page, brand-voice empty
  state (P2.C081-085).
- Export Readiness Score (live) — 13-item scorer summing to exactly 100,
  module-load invariant guard, recompute on every publish/save/generate,
  surfaced via `<ExportReadinessScore />` (P2.C086-090).
- Tier evaluation — deterministic `evaluateTier(seller)` runs on order
  completion; promotes immediately + audit-logs; demotions deferred to the
  P5.C013 warning flow rather than silently demoting (P2.C089).
- Restricted goods + counterfeit scanners — keyword scan with word-boundary
  regex + hyphen normalisation, six restricted categories + 33 protected
  brands; flagged listings go to `status='review'` with typed reasons; admin
  queue at `/admin/listings/review` with approve/reject (P2.C091-095).
- Phase 2 exit data — 3 seeded sellers (Priya Sharma / Studio Neel / Kochi
  Spice Collective) + 12 published products + stories + photos + embeddings
  + ERS scores via `npm run db:seed:phase2`; idempotent (P2.C096).
- E2E gate + seeded-product test (P2.C097).

## Phase 4 deferrals (new — picked up in Phase 5/6 or beyond)

### Payments + payouts
- [ ] **PA-CB partner selection (Open question §22)** — haat needs a
  Payment Aggregator Cross-Border partner for INR settlement +
  upstream FIRC issuance. Candidates: Razorpay PA-CB, PayPal PE,
  Skydo, Cashfree. Decision blocks real (vs mock) FIRC PDFs
  superseding the haat-issued provisional certificate. → **Pre-soft-launch**
- [ ] **PayPal refunds** — needs the capture_id we don't persist at
  MVP. `PayPalProvider.refundIntent` returns `not_supported` until
  this lands. → **P5 / P6**
- [ ] **Differential commission by tier** — currently 8% flat. Trade
  tier wants 4%, verified 6% to match the spec's "rewards behaviour"
  framing. → **P5.C011-015** (tier evaluation)
- [ ] **Quick-charge with saved card** — saved methods picker is
  rendered on /checkout but the actual charge-with-vault flow isn't
  wired. Charge happens through one-off card form for now. → **P5**

### Logistics + customs
- [ ] **Per-carrier webhook signature verification** — single shared
  `LOGISTICS_WEBHOOK_SECRET` at MVP. Each carrier's real webhook
  uses its own scheme (DHL HMAC on a subset of headers, FedEx JWS,
  etc.). Per-carrier secrets land per real-integration runbook. → **P6**
- [ ] **Customs HS-code roll-up** — `mark-packed` defaults the
  shipment-level HS code to `000000`. The real path picks the most
  restrictive HS code across the bundle's lines. → **P6.C081-085**
- [ ] **Variant-stock FOR UPDATE in createOrder tx** — covers the
  theoretical oversell race (P4.C092 audit). → **P6.C091-095**

### Compliance + data
- [ ] **Real GSTR-8 JSON upload (not CSV)** — GSTN portal accepts a
  specific JSON schema; the CSV ops downloads is a stop-gap for
  CA-assisted filing. → **P6.C076-080**
- [ ] **GDPR data-export rate limit** — currently 1-per-request, no
  per-user-per-day cap. Needs Redis. → **P5.C026-030**
- [ ] **GDPR delete-account flow** — soft delete + 90d hard purge.
  Plan §P6.C064 covers this. → **P6.C061-065**
- [ ] **Cookie-consent re-prompt on v2 bump** — the version byte is
  there; the re-prompt UI isn't. → **P5/P6 polish**
- [ ] **DPDP (India) granular consent surfaces** — separate consent
  records for marketing vs analytics tied to the user record (not
  just the cookie). → **P6.C051-055**

### Security
- [ ] **Real AWS KMS swap for envelope encryption** — current
  `wrapKey/unwrapKey` use the env-loaded master key. KMS Encrypt /
  Decrypt are the one-file swap. → **Pre-soft-launch**
- [ ] **Redis-backed rate limiter** — in-memory works at MVP scale +
  single Node region. The interface is the same. → **P6.C081-085**
- [ ] **Per-device sessions list** — same item as Phase 3's BACKLOG;
  bundled with passkey / WebAuthn support. → **P6.C056-060**

### Observability
- [ ] **Real Sentry + sourcemap upload** — capture seam already
  abstracts; just needs SENTRY_DSN + the CLI step in the deploy
  pipeline. → **Pre-soft-launch**
- [ ] **Real Langfuse SDK** — `withLangfuseTrace` wrapper currently
  logs structured JSON; swap to the Node SDK when keys land. → **P5**
- [ ] **Real Mixpanel SDK** — `track()` dispatcher swaps. → **P5**
- [ ] **Admin Today: AI cost tile** — needs the Langfuse webhook
  feed or a local `ai_calls` rollup table. → **P6.C086-090**

### Stress + perf
- [ ] **pg_stat_statements + EXPLAIN ANALYZE sweep** — full
  production-grade query review. → **P6.C091-095**
- [ ] **k6 / autocannon CI gate** — adopt one and pin p95 thresholds
  on PR. → **P6.C091-095**

## Done in Phase 1 (kept for the audit trail)
- Tooling (Next 16, Biome, Husky), design tokens → Tailwind 4, brand atoms +
  brass-guard, Supabase + Drizzle + env validation, core schema (users, sellers,
  bank_accounts, audit_logs, mailing_list, carts), auth (buyer + seller),
  i18n (`t()` + typed bundle + Intl format), email (provider-abstracted), three
  surface navs, currency/language pickers (geo-aware, cookie-persisted), empty/
  loading/error states, buyer editorial home + newsletter capture, seller
  dashboard shell + sub-pages, buyer cart (store + schema + badge + empty page),
  Vitest + Playwright scaffolds with 25 unit + 5 E2E tests, observability
  capture seam, six security headers, root `proxy.ts` (session refresh +
  country cookie), ADR-001, runbook.
