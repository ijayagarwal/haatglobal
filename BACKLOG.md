# haat — backlog (tracked, deferred)

Items deliberately deferred during the build, with the chunk/phase where they
should be picked up. Not bugs — conscious "later, on purpose" decisions.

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

## Observability
- [ ] **Activate @sentry/nextjs** — install the SDK + add a real init in
  `lib/observability/capture.ts` (one-file swap; all call sites already use
  captureException()). Wrap next.config with withSentryConfig for source-map
  upload. Needs `SENTRY_DSN` + `SENTRY_AUTH_TOKEN`. → deploy / **P4.C086**
- [ ] **Pino logger** — swap the console sink in `lib/log.ts` for Pino +
  pino-pretty (dev). Interface stays the same. Add request-id correlation via
  AsyncLocalStorage in middleware. Edge-runtime callers stay on console. →
  **P4.C086**
- [ ] **Mixpanel events** — instrument the spec §18 funnel (signup, list,
  buy, refund, RFQ) once the corresponding flows exist. → **P4.C088**

## Performance
- [ ] **Editorial homepage is dynamic, not static** — the nav/footer resolve
  currency from cookies (`cookies()` → dynamic render), so `/`, `/b2b`, `/brand`
  render per-request. Fine for MVP (product/cart pages are dynamic anyway for
  per-buyer pricing). Optimise the *editorial* pages later via Partial
  Prerendering (static shell + dynamic currency holes) OR read the footer
  picker's value client-side. → **P6.C021-025** (perf budgets)

## Testing
- [ ] **axe-core automated a11y** in CI — manual a11y review stands in until the
  test scaffold lands. → **P1.C086-C090**
- [ ] **env negative-path unit test** — assert `lib/env.ts` throws on missing/
  malformed vars (positive path proven via /api/v1/health). → **P1.C086**
- [ ] **Authed seller dashboard render E2E** — C080 verified the auth *gate*
  (anon→login) + build, not the rendered greeting/tiles with a real seller
  session (Supabase session cookies are fiddly to hand-craft for curl). Cover
  with Playwright signing a seller in. → **P1.C089 / P2.C097**

## Deferred features (per spec §6 + user direction)
- [ ] **AI image processing** — background removal, quality scoring, reverse-image
  counterfeit detection. User directed: upload seller photos as-is at MVP.
  → **Phase 1.5**
- [ ] **OpenAI provider** — wire as a second LLM/embedding provider behind the
  existing abstraction for cost/load balancing. → post-MVP
- [ ] WhatsApp onboarding + notifications (AiSensy) → **Phase 1.5/2**
- [ ] Voice listing (Sarvam + Deepgram) → **Phase 1.5**
- [ ] Hindi UI, then AR/FR/DE/ES → **Phase 1.5 / Phase 2**

## Docs
- [ ] **ADR-001 (stack version drift)** — record why we run Next 16 / React 19 /
  Tailwind 4 vs the plan's Next 14 / Tailwind 3, and the Tailwind-4 CSS-first
  token consequence. → **P1.C097** (Phase 1 exit)
