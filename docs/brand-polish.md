# Brand + visual polish — Plan P6.C081-085

Captures the final visual polish landed in Phase 6 chunks C081-085:
error paths, loading shells, favicon set, dynamic social cards.

## Error paths

| Path | File | Voice |
| --- | --- | --- |
| 404 | `app/not-found.tsx` | "This page seems to have wandered off." |
| Route error | `app/error.tsx` | "Something went sideways." |
| Global root error | `app/global-error.tsx` | "Something went sideways." (HTML shell) |
| Offline | `app/offline/page.tsx` (P6.C038) | "The haat is waiting for you to reconnect." |

All four pages render on the bone canvas with ink text, the
wordmark on top, a single primary CTA. No technical jargon, no
blame on the user. The `error.tsx` boundary captures via
`lib/observability/capture` so Sentry picks up everything.

## Loading shells

`app/loading.tsx` (P6.C082) is the catch-all loading shell —
skeleton title + 6-card grid with `prefers-reduced-motion`
honoured via the Skeleton primitive (which inherits the global
override from `app/globals.css`).

Most buyer surfaces ship their own loading.tsx with shape-matched
skeletons; the root shell only renders when a surface hasn't
defined one.

## Icon + favicon

| Asset | Source | Sizes | Notes |
| --- | --- | --- | --- |
| Browser favicon | `app/icon.tsx` (P6.C083) | 64×64 PNG, downscaled by browsers | Dynamic via `ImageResponse` |
| Apple touch icon | `app/apple-icon.tsx` | 180×180 PNG | Picked up by iOS home-screen |
| Manifest icon | `/public/icon.svg` | SVG (any size) | Loaded by `app/manifest.ts` |
| Legacy favicon.ico | `app/favicon.ico` | 16+32+48 ICO | Pre-Next.js 16 holdover; browsers prefer `/icon` |

Final raster icon set (the maskable / monochrome / splash
variants spec'd by PWA Builder) is BACKLOG once the brand mark
ships to design-locked status.

## Social cards (OG images)

Generated dynamically via `next/og` `ImageResponse`. No raster
assets shipped in git — Edge runtime renders each card on
demand.

| Surface | Route | Layout |
| --- | --- | --- |
| Site default | `app/opengraph-image.tsx` | Wordmark large + tagline + domain |
| Per-product | `app/(storefront)/products/[slug]/opengraph-image.tsx` (P6.C084) | Hero photo left 60% · text block right 40% · brass dot mark |
| Per-collection | `app/(storefront)/collections/[slug]/opengraph-image.tsx` (P6.C084) | Hero photo full-bleed · gradient overlay · name in lower half |

All cards are 1200×630 (the safe-for-everything social size).
Falls back to a brand-voice default when the row can't be
loaded so a crawler never gets a half-cooked card.

Font note: Satori (the engine behind `ImageResponse`) falls
back to system fonts at MVP. Bundling Fraunces variable +
Inter for Edge renders is BACKLOG — the visual gap is small
(Georgia is a passable Fraunces stand-in) but worth closing
before the brand audit cycle.

## Verification

```sh
# View each card locally
open http://localhost:3000/opengraph-image
open http://localhost:3000/products/<slug>/opengraph-image
open http://localhost:3000/collections/<slug>/opengraph-image

# Twitter Card validator
# https://cards-dev.twitter.com/validator

# Facebook Sharing Debugger
# https://developers.facebook.com/tools/debug/
```

## Backlog

- Raster favicon set (16/32/48/64/96/128/256 ICO + PNG fallback)
  + maskable + monochrome — wait until brand audit locks the
  dot-mark variants
- Per-category OG image (currently inherits site default)
- Per-seller OG image (currently inherits site default)
- Bundle Fraunces + Inter variable fonts for OG renders so the
  brand voice + the rendered text agree pixel for pixel
- Pixel diff in CI on OG outputs once the OG-driven pages
  stabilise (P6.C091-095 visual regression task)
