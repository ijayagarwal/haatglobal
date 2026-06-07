# SEO readiness — Plan P6.C046-050

Captures the search-engine-discoverability posture of haat at the
close of Phase 6 chunks C046-050.

## What's wired

### `robots.txt`

`app/robots.ts` emits `/robots.txt`:

- `User-agent: *` allowed on `/`
- Disallowed: `/admin`, `/field-rep`, `/api`, `/tokens`,
  `/_design`
- Sitemap reference: `${siteInfo.url}/sitemap.xml`

### `sitemap.xml`

`app/sitemap.ts` emits a dynamic sitemap rebuilt hourly
(`revalidate = 3600`). Composition:

| Source | URL pattern | Frequency | Priority |
| --- | --- | --- | --- |
| Static marketing | `/`, `/about`, `/contact`, `/collections`, `/b2b`, `/sell`, `/legal/*` | daily / monthly | 0.3 – 1.0 |
| Categories | `/c/[slug]` for every `categories.active=true` | daily | 0.9 |
| Collections | `/collections/[slug]` where `publishedAt <= now()` | weekly | 0.9 |
| Products | `/products/[slug]` where `status='published'` | weekly | 0.8 |
| Seller stories | `/sellers/[slug]` for every published story | monthly | 0.7 |

50,000-URL hard limit per the sitemap spec gives us multi-year
headroom at MVP scale. When the catalogue grows past that, swap
to a sitemap-index.

### Open Graph + Twitter cards

| Surface | `title` | `description` | `og:image` | `canonical` |
| --- | --- | --- | --- | --- |
| `/` | inherited from root metadata | inherited | — | implicit |
| `/c/[slug]` | category name | category description | — | `/c/[slug]` |
| `/collections/[slug]` | collection name | intro excerpt | hero image | `/collections/[slug]` |
| `/products/[slug]` | product title | description first 200 chars | hero photo | `/products/[slug]` |
| `/sellers/[slug]` | name · craft | bio | first workshop photo (when HTTPS) | `/sellers/[slug]` |

Twitter card type is `summary_large_image` everywhere we ship
an `og:image`.

### JSON-LD structured data

`lib/seo/json-ld.ts` exposes three pure builders:

- **`organizationJsonLd()`** — site-wide identity. Mounted in
  `app/(storefront)/layout.tsx` so every buyer page emits one.
  Payload: `name`, `legalName`, `url`, `logo`, `description`.
- **`productJsonLd(input)`** — per-product. Includes
  `Offer.priceCurrency` + `Offer.price` + `Offer.availability` +
  `Offer.itemCondition`. `aggregateRating` only when
  `reviewCount > 0`. Mounted via inline `<script
  type="application/ld+json">` on `/products/[slug]`.
- **`breadcrumbJsonLd(items)`** — 1-indexed `ListItem` entries
  mirroring the visible crumb trail. Mounted on
  `/products/[slug]`.

Unit tests (`tests/unit/seo-json-ld.test.ts`) pin the payload
shape — Google Rich Results Test expectations as of P6.C048.

### Canonical strategy

Every metadata-equipped page sets `alternates.canonical` to the
absolute URL of its primary surface. Notable:

- Filtered category URLs (`/c/[slug]?tier=trade&material=silk`)
  set `robots: { index: false, follow: true }` so Google
  crawls outbound links but doesn't split crawl budget across
  permutations. The canonical points at the bare landing.
- Search results (`/search?q=*`) carry `robots: { index: false,
  follow: true }` site-wide.
- Admin / field-rep surfaces all set `robots: { index: false,
  follow: false }` at the page level in addition to the
  robots.txt disallow.

## Known gaps + tracked work

- **Aggregate ratings missing on most products** — review
  pipeline ships but most seeded products have no reviews. Once
  real buyers leave reviews the `aggregateRating` block in the
  Product payload populates automatically.
- **Final raster icon set + brand-social images** — the
  Organization JSON-LD references `${siteInfo.url}/apple-icon`
  (dynamic 180×180). The 512×512 PNG set arrives in P6.C083.
- **Social profile `sameAs` URLs** — empty for now. Add Twitter,
  Instagram, LinkedIn URLs when the brand social accounts are
  registered (post-launch).
- **Per-product OG image dimensions** — Twitter wants `og:image`
  with explicit `width` / `height`; we currently only send the
  URL. Add when the final product photography lands.

## Running the validators

```sh
# Build + start
npm run build && npm run start

# Google Rich Results Test
#   https://search.google.com/test/rich-results?url=…
# Submit a published product URL

# Sitemap validator
#   https://www.xml-sitemaps.com/validate-xml-sitemap.html

# Local sitemap inspection
curl -s http://localhost:3000/sitemap.xml | head -40
```

## Gate

`tests/unit/seo-json-ld.test.ts` runs in `npm run test:unit` and
guards the payload shape against regressions. The full validation
loop (Rich Results Test + Search Console submit) is a manual
post-deploy task tracked for soft-launch readiness (P6.C091-095).
