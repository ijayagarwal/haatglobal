# haat — backlog (tracked, deferred)

Items deliberately deferred during the build, with the chunk/phase where they
should be picked up. Not bugs — conscious "later, on purpose" decisions. Items
struck through are done.

## Security / data integrity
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

## Testing
- [ ] **axe-core automated a11y** in CI — Vitest + Playwright are wired (P1.C086-090),
  but axe-core itself isn't yet. Manual a11y review still stands in. → **P6.C026-030**
- [x] ~~**env negative-path unit test**~~ — done in P1.C086 (`tests/unit/env.test.ts`)
- [ ] **Authed seller dashboard render E2E** — C080 verified the auth *gate*
  (anon→login) + build, not the rendered greeting/tiles with a real seller
  session (Supabase session cookies are fiddly to hand-craft for curl). Cover
  with Playwright signing a seller in. → **P2.C097**
- [ ] **Authed buyer cart E2E** — add items via store, refresh, assert
  persistence + badge count + drawer (Phase-3 when real products exist).
  → **P3.C014 / P3.C097**

## i18n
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
