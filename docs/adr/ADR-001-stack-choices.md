# ADR-001 — Stack choices for haat MVP

> **Date**: 2026-05-26
> **Status**: Accepted (frozen for Phase 1)
> **Context**: Closing Phase 1 of the [haat master plan](../../../.claude/plans/hey-you-the-world-buzzing-stallman.md). This ADR records *why* each layer of the stack is what it is — especially where reality diverged from the plan written before the first `npm install`.

---

## 1. Framework — Next.js 16 (App Router), not Next.js 14

**Plan said**: Next.js 14.
**Reality**: Next.js **16.2.6** — the latest stable when scaffolding ran. `create-next-app@latest` produced it, with `AGENTS.md` shipped in the scaffold warning that "this is NOT the Next.js you know."

**Why we accepted the drift**:
- Pinning to an older Next would have left us patching CVEs on day one.
- The Next 16 docs are bundled in `node_modules/next/dist/docs/` and consulted file-by-file as needed (per `AGENTS.md`).
- Three real divergences from training-era Next surfaced and were handled cleanly:
  1. `cookies()` is **async** in route handlers / server components (`await cookies()`).
  2. `searchParams` on pages is a **Promise**.
  3. The `middleware.ts` file convention is **deprecated**; renamed to `proxy.ts` with the exported function `proxy` (P1.C094 migration).

**Tradeoff**: training-era examples sometimes need adaptation. Mitigated by always reading the bundled docs before touching Next-specific APIs.

---

## 2. Styling — Tailwind CSS 4, not Tailwind 3

**Plan said**: Tailwind 3 with `tailwind.config.ts`.
**Reality**: Tailwind **4** — CSS-first configuration via `@import "tailwindcss"` and `@theme { ... }` in `app/globals.css`. No `tailwind.config.ts` file.

**Why we accepted the drift**:
- Tokens live in CSS *and* become utility classes automatically (no JS↔CSS sync layer).
- Variable redefinition is simpler than v3's `theme.extend`.
- Existing experience: design tokens are mirrored in `tokens/*.ts` (TS source of truth) and emitted as CSS variables in `globals.css` — so component code can read them either way (`bg-bone` utility *or* `var(--color-bone)` inline).

**Tradeoff**: most Tailwind-3 documentation doesn't apply. The `tw-animate-css` package was added for the `animate-in`/`fade-in-0`/`zoom-in-95`/`slide-in-from-*` utilities (used by Dialog/Sheet).

---

## 3. Backend collapsed into Next.js (no separate Fastify)

**Plan suggested**: Next.js front-end + separate Fastify backend (matching the original Build Spec § 11).

**Decision**: **One Next.js app** — Route Handlers for webhooks/public REST (`app/api/v1/...`), Server Actions for forms.

**Why**:
- Solo build: one repo, one deploy, one type system end-to-end.
- ~40% less boilerplate (no CORS, no shared-types package, no duplicated env validation).
- The split can happen later if scaling demands it; nothing structural blocks it.

**Tradeoff**: heavy AI workloads will share Next.js's serverless lifecycle. Background jobs (BullMQ + Upstash Redis) ship in Phase 4 to offload long-running work.

---

## 4. ORM — Drizzle (with one important compromise on cross-schema FKs)

**Why Drizzle over Prisma**:
- TypeScript-first; the inferred types compose naturally with Zod.
- Lighter — no separate generation step, no managed query engine.
- First-class Postgres features (`pgvector`, check constraints, partial indexes).
- Plays cleanly with `postgres.js` driver + Supabase pooler (`prepare: false`).

**The compromise — no ORM-level FK to `auth.users`**:
The Supabase pattern is `public.users.id REFERENCES auth.users(id) ON DELETE CASCADE`. Modelling this through Drizzle made `drizzle-kit generate` try to `CREATE SCHEMA "auth"` and `CREATE TABLE auth.users`, colliding with Supabase's managed objects. The cleanest path was:

- `public.users.id` = plain `uuid PRIMARY KEY`. The application (Server Action) sets it equal to `auth.uid()`.
- The DB-level cascade is deferred to a hand-written migration (P4.C081) kept out of Drizzle's snapshot to prevent diff drift.

Tracked in `BACKLOG.md` so it isn't forgotten.

`schemaFilter: ["public"]` in `drizzle.config.ts` ensures drizzle-kit never touches Supabase's `auth`, `storage`, etc.

---

## 5. Validation — Zod everywhere

A single Zod schema at every boundary:
- **Env**: `lib/env.ts` parses on import, fails loudly. The negative path is unit-tested (`tests/unit/env.test.ts`).
- **Forms**: schemas shared between Server Actions and the typed inputs they accept.
- **AI output**: structured Claude responses go through Zod (lays the foundation for Phase 2's listing generator).

**Why**: one schema = one source of truth = one place to evolve when reality changes.

---

## 6. Formatter / linter — Biome, not ESLint + Prettier

**Why**:
- One tool, one config, one process — meaningfully faster CI.
- Type-aware lint rules without a separate plugin.
- Native CSS support handled Tailwind 4's `@theme` / `@apply` correctly once `tailwindDirectives: true` was enabled.

**Custom guard layered on top**: `scripts/check-brass.mjs` enforces that the reserved `brass` palette is used *only* inside `<GITagStamp />`. Wired into `npm run check`. Verified to fail loudly on an intentional violation.

---

## 7. Auth — Supabase Auth via `@supabase/ssr` 0.10

The modern `getAll` / `setAll` cookie API (introduced in `@supabase/ssr` ≥ 0.5). Three clients live in `lib/auth/`:

- `supabase-server.ts` — Server Components & Server Actions (user-scoped, anon key + RLS).
- `supabase-client.ts` — Client Components (browser).
- `supabase-middleware.ts` — `updateSession` called from `proxy.ts` on every request for token refresh.

Plus a `createSupabaseServiceClient` for trusted RLS-bypassing system ops (payouts, escrow release). Never exposed to the browser.

**Email confirmation is ON** in the Supabase project; the app handles the "check your email" state cleanly. Disable in dashboard for frictionless local testing.

---

## 8. State — server-first, Zustand for client islands

Default: Server Components reading from Drizzle directly. The cart is the one piece that *must* live client-side (anonymous browsing, instant updates) — Zustand with `persist` + `skipHydration` to avoid SSR mismatches. The server-side `carts` / `cart_items` tables exist for the merge-on-login flow that lands in Phase 3.

---

## 9. Testing — Vitest + Playwright

- **Vitest** with jsdom + `vite-tsconfig-paths` for the `@/*` alias. 25 unit tests at Phase 1 close (Button, cart store, env negative-path, format, i18n `t()`).
- **Playwright** Chromium, **serial workers**. Cold-route compilation under parallel dev contention caused timeouts; serial keeps routes warm. Phase 6 cross-browser pass runs against a production build with parallelism re-enabled. 5 E2E at Phase 1 close.

---

## 10. Email — provider-abstracted with a dev preview sink

`lib/email/providers.ts` exports `EmailProvider`. Two impls:
- `ResendProvider` — real delivery (needs `RESEND_API_KEY` + a verified domain).
- `PreviewProvider` — dev default when no key. Writes the rendered HTML to `.email-previews/` and logs the path so every email is inspectable locally without sending real mail.

`sendEmail()` **never throws** — a mail failure must not break a signup or checkout. Failures log; results return `{ ok: false }`.

Templates use React Email with email-client-safe layout (Georgia for the wordmark — web fonts don't load reliably in mail clients).

---

## 11. Observability — seam first, SDK at deploy

`lib/observability/capture.ts` exports `captureException()` and `captureMessage()`. Today they structured-log to `lib/log.ts`. Activating real Sentry is a one-file swap — every call site (error boundaries, future Server Actions) already uses the seam.

Why not install `@sentry/nextjs` now: it's ~15 MB of dependencies and a `withSentryConfig` wrapper that buys nothing without a DSN. Tracked in BACKLOG for the deploy / P4 hardening pass.

---

## 12. Security headers — six in, strict CSP deferred (intentionally)

`next.config.ts` sets HSTS, X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, Permissions-Policy, X-DNS-Prefetch-Control. Verified via `curl -I`.

**Strict CSP with nonces is deferred to P6.C056**. Getting CSP right with Next 16 hydration + Tailwind + Supabase + Anthropic needs nonce middleware. A rushed CSP that breaks rendering is worse than no CSP. Tracked.

---

## 13. Mocked integrations behind interfaces

KYC, payments, logistics — all mocked at MVP behind a Provider interface in `lib/integrations/`. The provider switches (`KYC_PROVIDER`, `PAYMENT_PROVIDER`, …) in `.env.example` make swapping to real implementations a one-line change.

Real providers land in their planned phases (payments + logistics in P4, KYC providers later). The interfaces existing now means every feature that consumes them is already correct.

---

## What's *not* in this ADR

- Brand decisions — see Design System v2 (the companion document).
- Per-feature decisions — they live in their own commit messages (one commit per chunk).
- Open questions that need founder input — see the Build Spec § 22.

— Bruto, closing Phase 1.
