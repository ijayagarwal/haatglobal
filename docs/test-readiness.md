# Test readiness — Plan P6.C086-090

Captures the testing posture of haat at the close of Phase 6
chunks C086-090.

## E2E suite

9 Playwright specs live in `tests/e2e/`:

| Spec | Coverage |
| --- | --- |
| `home.spec.ts` | Buyer storefront hero + section structure |
| `buyer-signup.spec.ts` | Signup → buyer landing |
| `buyer-purchase-flow.spec.ts` | Browse → product → cart → mock checkout |
| `buyer-multi-seller-cart.spec.ts` | Multi-seller cart computes correct shipping per seller |
| `full-purchase-with-payment.spec.ts` | Razorpay test-mode end-to-end purchase + escrow path |
| `seller-listings-gate.spec.ts` | Seller listings surface gates per tier |
| `b2b-rfq-flow.spec.ts` | B2B: RFQ submit → quotes → accept → sample order |
| `review-and-tier-promotion.spec.ts` | Review submission triggers tier evaluation |
| `cross-browser-smoke.spec.ts` | Render smoke across all 6 browser projects (P6.C041) |

Browser projects (per `playwright.config.ts`):

- chromium — full suite
- firefox, webkit, webkit-mobile (iPhone 13), chromium-mobile
  (Pixel 7), edge — `CROSS_BROWSER_SMOKE` set only

Run with `npm run test:e2e`.

Two specs (review-and-tier-promotion, full-purchase-with-payment)
require seeded data + payment provider test keys; document
fixtures in `docs/runbooks/local-dev.md`. The other specs run
against any seeded DB state.

## Unit tests + coverage

`npm run test:unit` → 1202 passing + 5 skipped (the documented
brand-palette gaps from P6.C027).

`npm run test:coverage` → V8 coverage scoped to the pure-helper
modules that ship with unit tests:

| Metric | Threshold | Current |
| --- | --- | --- |
| Statements | ≥75% | 93.9% |
| Branches | ≥70% | 90.7% |
| Functions | ≥75% | 97.4% |
| Lines | ≥75% | 94.5% |

The scope is the `coverage.include` list in `vitest.config.ts`
— it grows as we add boundary tests. DB-bound code (Server
Actions, integrations, jobs) is exercised by Playwright E2E,
not unit tests; the 75% target on all of `lib/` from Build Spec
§20 is aspirational and tracked as ongoing BACKLOG.

### Folders currently covered

```
lib/a11y/                           lib/admin/collection-status
lib/admin/queue-sla                 lib/admin/refund-queue-stats
lib/admin/review-queue-stats        lib/compliance/purge-window
lib/field-rep/guards                lib/field-rep/pipeline
lib/flags/registry                  lib/i18n/format
lib/i18n/t                          lib/invite/redeem
lib/listing/export-readiness        lib/pwa/install-gate
lib/seller/compliance               lib/seller/slug
lib/seller/story-freshness          lib/seller/tier
lib/seo/json-ld                     lib/sequences/eligibility
lib/storage/path-guard              lib/tax/gstr8
```

## Production-build smoke

`npm run build` exits 0 cleanly as of P6.C085 — `/admin/*`
moved to `dynamic = "force-dynamic"` at the layout level so
the static-export pass no longer hits the DB.

Dev-only assumptions audited:

| Pattern | Where | Disposition |
| --- | --- | --- |
| `NODE_ENV !== "production"` | env-validator, t() dev throw, cron-auth, log debug | All defensive — cron auth requires explicit secret in prod; t() throws in dev, returns key in prod; logger downgrades verbosity in prod. |
| `localhost:3000` default | `lib/env.ts` `NEXT_PUBLIC_APP_URL` | Default-only — overridden in production env. |
| `secure: NODE_ENV === "production"` | `lib/consent/actions.ts` | Cookie secure-flag — correct. |

No prod-vs-dev divergence that would break the production build.

## Migration rollback

Runbook at `docs/runbooks/migration-rollback.md`:

- Roll forward (preferred): generate compensating migration
- Roll back (last resort): restore from Supabase snapshot per
  `docs/data-integrity.md` C062
- `drizzle-kit drop` deletes the most recent migration file,
  but does NOT reverse SQL already applied to a database

The last three migrations (0035 seller_stories.featuredAt,
0036 composite indices, 0037 invite_codes) all add columns or
tables; rollback would be a straightforward `DROP COLUMN` or
`DROP TABLE`. Quarterly drill rehearses the path.

## Running the gate locally

```sh
npm run check                          # biome + tsc + brass + logical-css
npm run test:unit                       # 1202 unit tests
npm run test:coverage                   # ≥75% on the scoped helper modules
npm run test:e2e                        # Playwright across browser projects
npm run build && npm run start          # production build + run
```

## Backlog

- Integration tests for DB-bound modules (Server Actions,
  jobs, integrations) so the coverage scope grows toward the
  ≥75% on all of `lib/` target
- Visual regression snapshots on Playwright runs (Phase 7)
- Automated coverage threshold in CI (currently checked
  locally pre-commit)
- E2E fixture seeding bundled with the test runner — currently
  the seeded-data specs need `npm run db:seed:phase5` first
