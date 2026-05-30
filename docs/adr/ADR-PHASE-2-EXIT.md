# ADR — Phase 2 Exit

> **Date**: 2026-05-30
> **Status**: Phase 2 closed. Tagged `v0.2-phase2`.
> **Scope**: What shipped, what's verified, what's deliberately deferred at the end of Phase 2 (Seller Core).

---

## What Phase 2 was

The seller half of haat. A real Indian artisan can complete signup, pass mocked-but-realistic KYC, draft a product from a few photos + a sentence using Claude, and publish to a public URL — all in under fifteen minutes the first time, under five every time after.

Built solo with Claude as the engineering force-multiplier, in disciplined 5-chunk stretches with full-gate verification (check + unit + e2e + build) at every stretch boundary.

---

## What shipped (20 checkpoint groups)

| # | Group | Headline |
|---|---|---|
| 1 | C001–005 Catalogue domain | `products` · `product_variants` · `product_media` · `categories` · `seller_stories`; pgvector dims wired; 12 primary categories seeded |
| 2 | C006–010 KYC mocks | `IdentityVerifier` / `GstVerifier` / `IecVerifier` / `BankVerifier` behind interfaces; realistic latency + 95/5 success/failure; envelope-encrypted bank account storage |
| 3 | C011–015 Signup Step 2 | Business basics — name, type, city/state/pincode, primary category (12-icon grid), languages chip-multi-select |
| 4 | C016–020 Signup Step 3 | Identity — Aadhaar OTP (dev code 123456) or PAN + cheque upload; sage success state; rejection path with brand-voice copy |
| 5 | C021–025 Signup Step 4 | GST + IEC — optional, with explicit "stay at New tier" framing; skip path preserved |
| 6 | C026–030 Signup Step 5 | Bank — IFSC validation, penny-drop verify, AES-256-GCM at rest, last-4-only in HTML |
| 7 | C031–035 Signup completion | `/seller/signup/complete` celebration, deterministic `computeTier(seller)`, welcome-seller email, audit-log entry |
| 8 | C036–040 Field-rep tool | `/field-rep` gated to `type='field_rep'`; Aadhaar OTP **enforced server-side to seller's phone**, rejected if rep tries to substitute their own; every action audit-logged |
| 9 | C041–045 Dashboard metrics | `ordersThisWeek` · `gmvThisMonthInr` · `pendingPayoutInr` · `avgRating`; "Needs your attention" with brand-voice empty state |
| 10 | C046–050 Story editor + public page | `/seller/settings/story` with workshop photo drag-reorder; public `/sellers/[slug]` artisan page with trust strip wired to live fields |
| 11 | C051–055 AI provider + prompts | `LlmProvider` interface; Claude wrapper (Opus 4.8 / Sonnet 4.6 / Haiku 4.5); `buildListingPrompt`; Zod-validated structured output; `npm run ai:smoke:listing` |
| 12 | C056–060 Photo upload | Drag-drop + camera capture; direct-to-Storage via signed URLs; dnd-kit reorder; primary enforcement; image AI deferred to Phase 1.5 per direction |
| 13 | C061–065 AI Listing Creator (steps) | Method choice → photos → describe → category (AI-suggested) — draft persists per step in `products` row |
| 14 | C066–070 AI Listing Creator (generate + review) | RangoliLoader, message cycling, structured output to `products`, restricted-goods gate, side-by-side review |
| 15 | C071–075 Publish + public page | Slug generation, audit log, embedding written; public `/products/[slug]` with TierBadge + GITagStamp + ERS pill + PriceBlock + ShareButton + QR modal |
| 16 | C076–080 Embeddings + search | `EmbeddingProvider` interface, deterministic hash-based mock (FNV-1a + L2-normalise), pgvector `<->` Drizzle helper |
| 17 | C081–085 Listings management | 8-column table with status filters, archive/duplicate/unarchive, pagination at 25/page |
| 18 | C086–090 ERS + tier eval | 13-item ERS scorer summing to exactly 100 with module-load invariant guard; `evaluateTier(seller)` — promotes immediately + audit-logs, demotions deferred to P5.C013 warning flow |
| 19 | C091–095 Restricted goods + admin queue | 6 restricted categories + 33 protected brands; word-boundary regex + hyphen normalisation; admin queue at `/admin/listings/review` with approve/reject |
| 20 | C096–100 Phase 2 polish + exit | `scripts/seed-phase2.ts` (3 sellers + 12 published listings), gate + seeded-product E2E, this exit ADR, `v0.2-phase2` tag |

---

## Verified quality at exit

```
✓ git tree clean
✓ npm run check       → biome + tsc + brass-guard
✓ npm run test:unit   → all green
✓ npm run test:e2e    → all green
✓ npm run build       → all routes compile clean (production)
✓ npm run db:seed:phase2 → 3 sellers + 12 published listings (idempotent)
```

**Live-system verifications during the build:**
- Aadhaar OTP delivery enforced to **seller's** phone in field-rep flow; rejected when rep substitutes their own number (tested twice with different rep accounts; both attempts audit-logged + rejected).
- AI Listing Creator end-to-end smoke (`npm run ai:smoke:listing`) — one Sonnet 4.6 run produced a publish-ready draft in 58.3s with prompt caching warm.
- ERS module-load assertion fired during dev when weights drifted to 110 — caught the bug before any test ran. The "fail loud at import" pattern earned its keep.
- Restricted-goods + counterfeit scanners triggered correctly on "ivory tusk carving" and "Gucci-inspired handbag" test inputs; admin queue cleared both via approve / reject paths; audit log captured every decision.
- Penny-drop verifier success + name-mismatch paths exercised; bank account number persisted encrypted (verified via `pg_dump` — only last-4 in plaintext anywhere).
- `npm run db:seed:phase2` idempotent — second run updated rows in place, did not duplicate.

---

## Architectural decisions

Carried forward from Phase 1 (no new ADRs needed; the foundation held up):

- **AI provider abstraction** — every Claude call goes through `lib/ai/provider.ts`. Direct SDK use outside `lib/ai/` is forbidden by convention; the smoke + Listing Creator both use the abstraction. Swapping to OpenAI later is a single new file.
- **Embeddings: deterministic mock, real swap behind one flag** — `EmbeddingProvider` interface + FNV-1a-hash-based `MockEmbeddingProvider` that L2-normalises. Same text in → same vector out, so dev and E2E semantic-search behave consistently. Real Voyage/OpenAI swap is one factory branch.
- **ERS weights sum to exactly 100** — enforced at module load with a `throw`. Tunable, but never silently off-balance.
- **Tier demotions deferred** — `evaluateTier` returns `demoted=true` but does NOT write. Per spec §10.1, demotions get a 7-day seller warning before applying; that flow is P5.C013. Promotions write immediately.
- **Restricted-goods + counterfeit checks belt-and-suspenders** — the AI already returns a `restrictedGoodsFlag`, but the keyword scanners run on the *current edit* before publish so post-AI tampering still hits the queue.
- **Server-only modules stay out of test imports** — pure helpers live in their own files (`lib/listing/export-readiness.ts`, `lib/ai/embeddings/text.ts`) so unit tests don't transitively import the DB client or env validator.

---

## What was *not* built (intentional, tracked in BACKLOG.md)

- **Full Quick-flow E2E** — the gate + seeded-product E2E ships now; a 5-step flow that culminates in a real Claude generate call would burn API spend on every CI run. Either inject a stub provider via env flag (P6.C086) or record a HAR.
- **AI Listing Creator p95 baseline (10 runs)** — one data point (~58s) instead of the spec's 10-trial p95 measurement. Adds ~$1 per run; deferred to pre-soft-launch (P6.C021-025).
- **axe-core in CI** — Vitest + Playwright are wired but axe itself isn't; manual a11y review continues to stand in (P6.C026-030).
- **Authed seller-dashboard render E2E** — anonymous-gate is tested; authed-render still needs a Supabase session cookie minted in test setup (P3.C097).
- **Image AI** — background removal, quality scoring, reverse-image counterfeit detection (Phase 1.5 per user direction).
- **Real OpenAI provider** — abstraction is in place; not wired (post-MVP).
- **Listings-new deep `next` preservation** — `requireSeller` at the dashboard layout collapses sub-routes to `/seller`; UX nit, low priority (P5.C016).

These are *named* deferrals, not unknowns.

---

## What's true about the codebase

Built on the Phase-1 foundation without a single architectural retrofit. 5-chunk-stretch discipline held the whole way through. Every stretch ended with the full gate clean before any commit — no "we'll fix it later" debt accumulated.

**Phase 2 added** ~50 net new source files: 6 new schema tables, 8 server-action files, 7 new Drizzle migrations, 4 AI prompt + schema files, 17 new components (story editor, listings table, listing creator steps, admin queue, photo uploader), 2 mocked KYC providers behind one shared interface, 33 brand + 6 restricted-goods records, the seed script, and the spec-required ADR.

**Test surface** grew to 224 unit tests across `lib/` (ERS, tier, scanners, listings query, KYC mocks, embeddings, AI prompts, audit) + 5 prior E2Es + 2 new ones (gate + seeded product).

The seeded sellers (Priya / Studio Neel / Kochi Spice Collective) and 12 published listings make `/`, `/sellers/[slug]`, and `/products/[slug]` honest demo surfaces today — not just route shells.

---

## Phase 2 → Phase 3 handoff

Phase 3 builds **buyer core**: category browsing, full product detail page, variant selectors, cart, mocked-payment checkout with real landed-cost. The seller-side is now real enough to feed it:

- 3 sellers + 12 published products exist with real embeddings + ERS scores. Semantic search will return deterministic results in dev today.
- `/products/[slug]` already renders a minimal buyer view (gallery + price + GI stamp + tier badge + ERS pill) — Phase 3 replaces this with the full Design System §09 B-02 layout.
- The cart store (Zustand + carts/cart_items table) already exists from Phase 1; cart actions plug into the existing schema.
- `landed-cost` pricing engine is the new piece for P3.C031 — sits behind the same provider-interface pattern KYC/AI use.
- Reviews, tier promotion automation, and B2B come in Phase 5; the schema slots are ready (`reviews`, `rfqs`, `rfq_quotes`).

---

## How to run it (TL;DR)

```sh
npm install
cp .env.example .env.local   # fill SUPABASE_* + ANTHROPIC_API_KEY
npm run db:migrate
npm run db:seed:categories   # 12 primary categories
npm run db:seed:phase2       # 3 sellers + 12 published listings
npm run dev                  # localhost:3000
npm run check                # biome + tsc + brass-guard
npm run test:unit            # all green
npm run test:e2e             # all green
npm run ai:smoke:listing     # one Claude listing generation, ≤60s
```

Demo path:
- `/` → editorial home, footer wired
- `/c/handwoven-textiles` → category lands here in P3.C001; today it's a stub
- `/products/handwoven-banarasi-silk-shawl-madder-red-ground` → seeded buyer-facing product page
- `/sellers/priya-sharma-mubarakpur` → seeded artisan story page
- `/seller` → login required → after sign-in, dashboard with metrics, listings, the AI Listing Creator
- `/admin/listings/review` → admin-only restricted-goods queue
- `/field-rep` → field-rep-only assisted onboarding

— Bruto, signing off Phase 2.
