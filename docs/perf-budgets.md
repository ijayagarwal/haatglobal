# Performance budgets — Plan P6.C021-025

This document captures the performance budgets haat targets across
buyer surfaces, the tooling that verifies them, and how to run each
check locally. Budgets come from Developer Build Spec §17.1 and
Plan P6.C021-025.

## Targets

### Lighthouse — `npm run lighthouse`

| Metric                       | Threshold |
| ---------------------------- | --------- |
| Performance score            | ≥ 90      |
| Accessibility score          | ≥ 95      |
| Best Practices score         | ≥ 90      |
| SEO score                    | ≥ 90      |
| Largest Contentful Paint     | ≤ 2.5 s   |
| First Contentful Paint       | ≤ 1.5 s   |
| Cumulative Layout Shift      | ≤ 0.10    |
| Total Blocking Time          | ≤ 300 ms  |

Runs against five buyer-critical URLs:

- `/` — homepage hero
- `/c/handwoven-textiles` — category landing
- `/search?q=shawl` — search results
- `/cart` — cart drawer
- `/collections` — collections index

Three runs per URL; the worst result is asserted against. Config:
`lighthouserc.json`. Output: `.lighthouseci/` (gitignored).

### Bundle size — `npm run analyze`

| Bundle               | Budget     |
| -------------------- | ---------- |
| Main shared JS       | ≤ 200 KB gzipped |
| Per-route chunks     | ≤ 80 KB gzipped  |
| First Load JS (any route) | ≤ 250 KB gzipped |

Output: HTML report in `.next/analyze/`. Inspect the treemap to spot
unexpected client-component growth.

### Image budgets

| Surface             | Format | Size            |
| ------------------- | ------ | --------------- |
| Homepage hero       | AVIF   | ≤ 200 KB        |
| Category hero       | AVIF   | ≤ 200 KB        |
| Product card thumb  | WebP   | ≤ 80 KB         |
| Product gallery (LCP) | AVIF | ≤ 200 KB        |
| Product gallery (rest) | WebP | ≤ 120 KB       |
| Artisan portrait    | WebP   | ≤ 60 KB         |

Enforcement: `next/image` with `formats: ["image/avif", "image/webp"]`
in `next.config.ts` plus per-component `sizes=…` hints. LCP-critical
images use `priority`; everything below the fold is lazy by default
(omit `priority`, rely on `loading="lazy"` default).

### Database read budget

| Surface             | p95 latency target |
| ------------------- | ------------------ |
| Homepage data loader | ≤ 250 ms          |
| Product detail page | ≤ 300 ms          |
| Search page (q≠"")  | ≤ 400 ms          |
| Seller dashboard    | ≤ 500 ms          |
| Admin queues        | ≤ 600 ms          |

Hot-path indices live in the Drizzle schema. The P6.C023 audit
added a covering index on `(products.status, products.publishedAt
DESC)` for the "Just landed" homepage query.

## Running checks locally

```sh
# Lighthouse — requires Chrome installed locally
npm run lighthouse

# Bundle analyzer
npm run analyze
# Open the report it printed at the end (typically .next/analyze/client.html)

# Type + lint + brass-guard
npm run check

# Unit tests
npm run test:unit
```

## CI integration (deferred)

When CI is provisioned (post-MVP), the gate is:

```yaml
- run: npm ci
- run: npm run check
- run: npm run test:unit
- run: npm run build
- run: npm run lighthouse
```

Until then, the budgets are verified locally before each tag.
