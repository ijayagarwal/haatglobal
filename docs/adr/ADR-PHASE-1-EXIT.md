# ADR — Phase 1 Exit

> **Date**: 2026-05-26
> **Status**: Phase 1 closed. Tagged `v0.1-phase1`.
> **Scope**: This document captures *what shipped*, *what's verified*, and *what is deliberately deferred* at the end of Phase 1 (Foundations) of the haat MVP build.

---

## What Phase 1 was

The first 100 chunks of the haat master plan — building the *foundation* on which Phases 2–6 (seller core, buyer core, payments, B2B, polish) sit. Not "an MVP" yet. A solid base.

Built solo with Claude as the engineering force-multiplier, in disciplined 5-chunk stretches with verification at every checkpoint.

---

## What shipped (20 checkpoint groups)

| # | Group | Headline |
|---|---|---|
| 1 | C001–005 Tooling | Next 16 + Biome + Husky + lint-staged pre-commit gate |
| 2 | C006–010 Design tokens | Full Design System v2 palette/typography/motion → Tailwind 4 `@theme` |
| 3 | C011–015 Wordmark + Footer | `lib/fonts.ts`, Wordmark 3 variants, robots/manifest/OG, brand-aligned Footer |
| 4 | C016–020 UI primitives | Button, Input, Textarea, Label, FieldError, Badge, Pill, Card, Dialog, Sheet, Toaster |
| 5 | C021–025 Brand atoms + brass-guard | GITagStamp (brass-reserved), TierBadge, ExportReadinessScore, PriceBlock; lint script enforces brass exclusivity |
| 6 | C026–030 Supabase + Drizzle + env | Live PG 17.6 connection, Zod-validated env, SSR clients (server/browser/edge), Drizzle config |
| 7 | C031–035 Core schema | `users` · `sellers` · `bank_accounts` · `audit_logs`; IFSC CHECK + RLS draft; first migration applied |
| 8 | C036–040 Authentication | Signup (email + Google), login (password + magic link), `/auth/callback` PKCE, session + RBAC helpers, `/account` |
| 9 | C041–045 Seller onboarding shell | 5-step flow with progress strip + checklist rail; Step 1 (Account) live; steps 2-5 navigable skeletons |
| 10 | C046–050 i18n | Typed `t()` + `en` bundle + `Intl` format (INR lakh grouping verified) |
| 11 | C051–055 Email | Provider-abstracted (Resend/Preview); React Email templates; welcome-buyer + welcome-seller wired to signup |
| 12 | C056–060 Navigation | BuyerNav (sticky, scroll-hairline), SellerNav (mobile bottom tab bar), B2BNav (indigo strip); surface layouts |
| 13 | C061–065 Currency + language | Geo-aware default → cookie override; lakh grouping + 7 currency locales; LanguagePicker with phase roadmap |
| 14 | C066–070 States | EmptyState, Skeleton + shimmer, RangoliLoader, error.tsx / global-error.tsx / not-found.tsx — all in brand voice |
| 15 | C071–075 Buyer home | Editorial hero, 3 category portals, Why-haat pillars, artisan strip, newsletter capture (mailing_list migrated) |
| 16 | C076–080 Seller dashboard | Greeting + 4 metric tiles + attention + recent orders + TierProgressBanner; all 5 sub-pages; `requireSeller()` |
| 17 | C081–085 Buyer cart | Zustand store with localStorage persist; reactive nav badge + pulse; carts/cart_items table; empty cart page |
| 18 | C086–090 Test scaffold | Vitest (25 unit) + Playwright (5 E2E); cart-store + env-negative-path tests both shipped |
| 19 | C091–095 Observability + security | Sentry-ready capture seam; 6 security headers; root `proxy.ts` (session refresh + country cookie) |
| 20 | C096–100 Docs + exit | README, ADR-001 (stack + drift), local-dev runbook, BACKLOG finalised, this exit ADR |

---

## Verified quality at exit

```
✓ git tree clean
✓ npm run check       → biome + tsc + brass-guard, 146 files, no fixes
✓ npm run test:unit   → 25/25 passing
✓ npm run test:e2e    → 5/5 passing (serial, with proxy active)
✓ npm run build       → 29 routes compile clean (production)
✓ npm run check:i18n  → advisory; 91-string migration surface tracked
```

**Live-system verifications performed during the build (not just at exit):**
- Database connection: `/api/v1/health` returns `{ok, database:ok}` against the real Supabase
- Auth flow: signup → profile → admin-confirm → password login → session → signout (round-tripped via the real Supabase Auth API)
- Schema constraints: IFSC `CHECK` rejects malformed, accepts valid; seller upgrade is idempotent; mailing_list upsert is idempotent
- Currency resolution: cookie precedence proven (`x-country: GB` → GBP; `Cookie: haat_currency=EUR` → EUR)
- Security headers: 6/6 present via `curl -I /` in dev and build
- Proxy: sets `haat_country` from `x-country: SG`, respects existing cookie
- Brass guard: confirmed to fail on injected violation (exit 1), passes on the real tree

---

## Architectural decisions

Recorded in detail in [`ADR-001-stack-choices.md`](./ADR-001-stack-choices.md). Highlights:

- Next 16 + React 19 + Tailwind 4 (vs the plan's Next 14 / Tailwind 3) — accepted with intent
- Single Next.js app (no separate Fastify) — solo-build pragmatism
- Drizzle (with no ORM-level FK to `auth.users` — deliberate, with the cascade tracked in BACKLOG)
- Zod everywhere; Biome over ESLint+Prettier
- Mocked integrations behind interfaces (one-line swap to real)
- Sentry-ready *seam* without the SDK installed (lighter MVP surface)
- Strict CSP deferred to P6 (rushed CSP is worse than none)

---

## What was *not* built (intentional, tracked in BACKLOG.md)

- Real Sentry SDK install + source-map upload (deploy task)
- Pino logger (perf upgrade)
- Mixpanel funnel instrumentation (depends on flows that don't exist yet)
- DB-level cascade FK to `auth.users` (handcrafted trigger)
- RLS policies *applied* (drafted in `drizzle/rls.sql`)
- Strict CSP with nonces (P6 hardening)
- App-level rate limiter (P4)
- AI image processing, voice input, WhatsApp, Hindi UI (Phase 1.5+ per spec)
- Full string migration to `t()` (incremental; pattern established)
- axe-core in CI (P6)
- Authed seller-dashboard E2E (P2 — Supabase cookies are fiddly to mock for Playwright; will sign in for real)

These are *named* deferrals, not unknowns.

---

## What's true about the codebase

**41 commits**, every one chunk-tagged and passing the pre-commit gate. 106 TS/TSX source files. 29 routes. 3 distinct surfaces (buyer storefront, seller dashboard, B2B portal), one design system. The pre-commit hook auto-reverted a bad commit once during the build — it works.

The foundation is genuinely production-shaped. Every piece that *would* exist in v1.0 either exists now or has its seam in place.

---

## Phase 1 → Phase 2 handoff

Phase 2 builds **seller core** (5-step onboarding fully functional with mocked KYC, AI Listing Creator with real Claude, fraud/restricted-goods scan, story page, field-rep tool). The foundation supports all of it:

- The Anthropic API key is configured; the AI provider abstraction is in place.
- `sellers`, `users`, `bank_accounts`, `audit_logs` schemas exist.
- The signup flow is functional through Step 1; Steps 2–5 are skeletons ready to be filled.
- The seller dashboard shell renders honest zero-state metrics — wiring real ones is straight reads from new rows.
- Email infrastructure delivers the welcome flow today and is ready for order notifications next.
- Test infrastructure is in place — every new feature gets unit + E2E coverage on the way in.

---

## How to run it (TL;DR)

```sh
npm install
cp .env.example .env.local   # fill the [NOW] block
npm run db:migrate
npm run dev                   # localhost:3000
npm run check                 # the gate
npm run test:unit             # 25 green
npm run test:e2e              # 5 green
```

— Bruto, signing off Phase 1.
