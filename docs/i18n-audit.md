# i18n verification — Plan P6.C031-035

This document captures the i18n posture of haat at the close of
Phase 6 chunks C031-035 and what infrastructure is in place to
make adding Hindi (Phase 1.5) and Arabic / French / German /
Spanish (Phase 2) a flag-flip rather than a rewrite.

## Status at audit

| Layer | Status |
| --- | --- |
| `t()` lookup + interpolation | shipped, dev-time throw on missing keys |
| `formatCurrency` / `formatNumber` / `formatDate` via Intl | shipped, 8 currencies pinned in tests |
| Locale fallback (unknown locale → en) | shipped, tested |
| CSS logical properties (`ms-*`, `me-*`, …) | enforced by `scripts/check-logical-css.mjs` in `npm run check` |
| Tailwind physical-CSS guard | shipped — gate fails on `ml-N`, `mr-N`, `text-left`, `margin-left:` |
| `dir` attribute switch for RTL | infrastructure in `LOCALES.ar.dir = "rtl"`; not yet wired to `<html>` |
| Per-surface string migration to `t()` | partial — see Known gaps |

## C031 — i18n scanner (advisory)

`npm run check:i18n` runs `scripts/check-i18n.mjs` and reports
JSX text candidates that aren't yet routed through `t()`. The
scanner is intentionally advisory (exits 0) because the
project-wide migration is tracked as Phase 1.5 work — failing
the gate today would block every PR on legacy strings.

Current count: ~1,330 candidates across ~216 files. Distribution:

- `~70%` — buyer storefront editorial copy
- `~20%` — seller dashboard headings + form labels
- `~10%` — admin + field-rep surfaces

The agreement going forward (set during P6.C031): **new code
must use `t()` for every user-visible string**. The scanner makes
new violations easy to spot in review. The historical strings
migrate alongside the Hindi bundle in Phase 1.5.

## C032 — Intl coverage

Every money + date + number formatting call routes through
`lib/i18n/format.ts`, which wraps `Intl.NumberFormat` and
`Intl.DateTimeFormat`. The eight buyer currencies are pinned in
`tests/unit/i18n-resilience.test.ts`:

| Currency | Locale | Sample |
| --- | --- | --- |
| USD | en-US | $4,200.00 |
| EUR | de-DE | 4.200,00 € |
| GBP | en-GB | £4,200.00 |
| INR | en-IN | ₹4,20,000.00 (lakh grouping) |
| AED | ar-AE | AED 4,200.00 / د.إ |
| CAD | en-CA | CA$4,200.00 |
| AUD | en-AU | A$4,200.00 |
| SGD | en-SG | S$4,200.00 |

The audit fixed five hand-formatted `$X.XX` / `toLocaleString("en-US")`
strings introduced in P6.C006-010 (admin RFQ + sellers surfaces).
Remaining hand-formatted strings on B2B contract + quote pages
are tracked in BACKLOG.

## C033 — CSS logical properties guard

`scripts/check-logical-css.mjs` is now part of `npm run check`.
It fails the build on any of:

| Forbidden | Use instead |
| --- | --- |
| `ml-N`, `mr-N` (Tailwind) | `ms-N`, `me-N` |
| `pl-N`, `pr-N` | `ps-N`, `pe-N` |
| `text-left` | `text-start` |
| `text-right` | `text-end` |
| `margin-left:`, `margin-right:` (CSS) | `margin-inline-start:`, `margin-inline-end:` |
| `padding-left:`, `padding-right:` | `padding-inline-start:`, `padding-inline-end:` |

The audit found and fixed three `text-left` violations on
seller-dashboard tables (`/seller/analytics`, `/seller/listings`,
`RecentOrdersTable`). After the fixes, the guard reports clean.

## C034 — Long-string overflow resilience

`tests/unit/i18n-resilience.test.ts` exercises:

- 500-character single-substitution interpolation — no
  truncation, no exception
- German-typical compound nouns in template substitution
- Unknown-placeholder graceful degrade (raw `{token}` preserved
  rather than crash)

Visual overflow inside layout containers is still a Phase 1.5
follow-up — we need to add German fixture pages to the storybook
once the seller-signup forms accept their final layout.

## C035 — Unknown-locale fallback

`tests/unit/i18n-resilience.test.ts` pins:

- `t("any.key", undefined, "hi")` returns the English value
- `t("any.key", undefined, "ar")` returns the English value (RTL
  locale doesn't crash)
- `ENABLED_LOCALES === ["en"]` so the picker only renders English
  as selectable
- All five future locales declared with phase tags so the picker
  knows which to render disabled

Setting `locale="hi"` via cookie or query-param therefore returns
English content rather than an empty page — the soft guarantee
that lets the picker ship before the bundles do.

## Known gaps + tracked work

Tracked in BACKLOG.md:

- Bulk migration of legacy JSX strings to `t()` — Phase 1.5
- B2B contract + quote pages still use `$X.XX` hand-formatting —
  defer until B2B i18n bundle lands
- `dir="rtl"` switch on `<html>` when locale changes — defer
  until Arabic bundle ships
- Per-locale Lighthouse run (German worst-case) — defer until
  the German bundle exists

## Running the gate locally

```sh
npm run check               # biome + tsc + brass + logical-css
npm run check:i18n          # advisory scanner — counts candidates
npm run guard:logical-css   # strict CSS gate (fails on physical)
```
