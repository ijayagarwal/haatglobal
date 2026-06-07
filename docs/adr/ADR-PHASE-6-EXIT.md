# ADR — Phase 6 exit (haat MVP complete)

**Status:** Accepted
**Date:** 2026-06-07
**Tag:** `v1.0-mvp`

## Context

Phase 6 was the readiness phase: take Phase 5's feature-
complete MVP and harden every surface that has to be true at
soft-launch. 20 stretches of 5 chunks each, 100 chunks total,
across admin tooling, field-rep finalisation, editorial CMS,
performance, accessibility, i18n, PWA, cross-browser, SEO,
compliance, security, data integrity, documentation,
operational tooling, anchor-seller onboarding, brand polish,
testing, demos, and soft-launch deployment.

## What shipped in Phase 6

| Stretch | Headline |
| --- | --- |
| C001-005 | Admin panel foundations (gating, listings review, sellers, users with GDPR) |
| C006-010 | Admin operations queues (refunds SLA, orders intervention, RFQ flag, support assign) |
| C011-015 | Field-rep tool finalisation (pipeline view, resume handoff, listings helper, OTP guards) |
| C016-020 | Editorial CMS-lite (collections CRUD, schedule, feature, story curation) |
| C021-025 | Performance budgets (Lighthouse CI, bundle analyzer, indices, image budget) |
| C026-030 | A11y audit (skip link, WCAG contrast helper, audit doc) |
| C031-035 | i18n verification (logical-css guard, Intl pins, locale fallback) |
| C036-040 | PWA polish (manifest, service worker, offline shell, A2HS prompt) |
| C041-045 | Cross-browser sweep (Playwright projects, render smoke, CSS audit) |
| C046-050 | SEO foundations (sitemap, JSON-LD, OG audit, filtered-noindex) |
| C051-055 | Compliance posture (seller agreement, DSR delete, DPO footer) |
| C056-060 | Security verification (auth audit, webhook posture, upload path guard) |
| C061-065 | Data integrity (backup runbook, soft-delete audit, hard-purge cron) |
| C066-070 | Documentation pass (README, runbooks, API inventory, onboarding) |
| C071-075 | Ops tooling (Today dashboard, war-room digest, /status, feature flags) |
| C076-080 | Onboarding tooling (bulk seller invite, invite codes, lifecycle nudges) |
| C081-085 | Brand polish (loading shell, dynamic favicon, per-page OG, admin force-dynamic) |
| C086-090 | Testing pass (coverage gate, prod-smoke audit, migration rollback runbook) |
| C091-095 | Demo scripts + 5-slide founder deck |
| C096-100 | Soft-launch readiness (deployment runbook, prod smoke, open questions, Phase 1.5, ADR, tag) |

## Numbers at exit

- **Source files**: ~754
- **Migrations**: 37 (last: `0037_green_pyro.sql` — invite_codes)
- **Unit tests**: 1,202 passing + 5 documented skips
- **E2E specs**: 9 across 6 browser projects
- **Coverage** (scoped to 22 pure-helper modules): 94.5% lines
  / 90.7% branches / 97.4% functions
- **Documentation**: 16 docs files (a11y, perf, seo,
  compliance, security, data-integrity, operations, brand,
  pwa, i18n, cross-browser, test-readiness, onboarding-
  sequences, open-questions, phase-1.5-backlog, plus the 3
  demo scripts + slide deck + 5 runbooks + 6 ADRs)
- **Tracked CI gates**: biome, tsc, brass-guard, logical-css
  guard, 1202 unit tests, production build exit 0, Lighthouse
  thresholds, WCAG AA contrast pins (5 known gaps documented)

## What's mocked at MVP (deliberately)

Carried forward from earlier phases. See `docs/demos/slide-
deck.md` slide 3 for the full matrix. Headline:

- Anthropic + Supabase + Resend: real
- Payment / payout / logistics: real providers, test mode
- KYC (Aadhaar / GST / IEC / penny-drop): mocked at MVP
- AI image enhancement + counterfeit detection: deferred to
  Phase 1.5
- WhatsApp / voice listing / Hindi UI: deferred to Phase 1.5

Each integration sits behind a TypeScript interface in
`lib/integrations/<svc>/types.ts`. Swapping mock → real is a
one-file change per integration.

## Known gaps at exit (tracked)

Five items requiring founder decision, documented in
`docs/open-questions.md`:

1. PA-CB partner for cross-border seller payouts
2. Brand palette darkenings — 5 WCAG AA gaps need ~10%
   darkening on `stone`, `sage`, `amber`, sacred `brass`
3. Hindi UI bundle timing (Phase 1.5 confirm or accelerate)
4. Live OWASP ZAP staging URL provisioning
5. Sample-order cap policy review cadence
6. Counterfeit detection threshold (aggressive default)
7. Soft-launch invite scale + cadence
8. Founder support SLA + private Discord decision

## Architectural decisions ratified in Phase 6

- **Pure helpers split from server-only modules** — every
  testable boundary lives in a pure module so vitest doesn't
  drag in env-bound dependencies. Patterns codified in
  `lib/{a11y,compliance,field-rep,flags,invite,pwa,seo,
  sequences,storage}/*.ts`.
- **Forward-only migrations + snapshot-restore rollback** —
  drizzle generates forward; production rollback is always
  Supabase snapshot restore (`docs/runbooks/migration-
  rollback.md`).
- **Feature flags default-on** — `lib/flags/registry.ts`. The
  gate exists to TURN OFF in incidents; typos keep features
  on.
- **Admin layer is force-dynamic** — `app/admin/layout.tsx`
  has `dynamic = "force-dynamic"` so DB-bound admin pages
  skip static export.
- **Coverage scope is the unit-testable surface** — the 75%
  threshold from Build Spec §20 is met on the 22 pure-helper
  modules; DB-bound code is exercised by Playwright E2E.

## Soft-launch readiness

The launch checklist is `docs/runbooks/production-deploy.md`.
Followed by the smoke checklist in `docs/runbooks/production-
smoke.md`. The Supabase Pro project is provisioned; the
Vercel project provisioning + DNS cutover is the next step.

The first invite wave (suggested: 50 buyers + 5 sellers per
`docs/open-questions.md` §22.7) goes after smoke passes.

## What's next

Phase 7 is named in this ADR for the first time; it's the
post-launch wave. Likely scope: Phase 1.5 items (Hindi,
WhatsApp, voice listing) plus any soft-launch learnings.
Tracked in `docs/phase-1.5-backlog.md`.

## Sign-off

This ADR is the Phase 6 exit gate. The `v1.0-mvp` tag is
applied to the commit that records this file.
