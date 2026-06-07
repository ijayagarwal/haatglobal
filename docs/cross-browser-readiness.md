# Cross-browser readiness — Plan P6.C041-045

Captures the cross-browser posture of haat's buyer surfaces and
the Playwright sweep that pins render-time portability.

## Browser support matrix

| Engine | Version target | Coverage |
| --- | --- | --- |
| Chromium (Chrome, Edge, Samsung Internet) | last 2 majors | Full purchase flow (chromium project) |
| Firefox (Gecko) | last 2 majors | Render smoke (firefox project) |
| Safari Desktop (WebKit) | 16+ | Render smoke (webkit project) |
| Safari iOS (WebKit) | 16+ | Render smoke (webkit-mobile, iPhone 13) |
| Android Chrome (Blink) | last 2 majors | Render smoke (chromium-mobile, Pixel 7) |
| Microsoft Edge | last 2 majors | Render smoke (edge channel) |

UC Browser (used in some emerging markets) is also Blink-based;
the chromium-mobile smoke covers its core rendering path.

## Playwright sweep

`playwright.config.ts` declares six projects. The full purchase
transaction runs only on the chromium project (state-changing, DB
seeding). Every other project runs `CROSS_BROWSER_SMOKE`:

- `tests/e2e/home.spec.ts`
- `tests/e2e/buyer-signup.spec.ts`
- `tests/e2e/cross-browser-smoke.spec.ts`

The smoke spec is the cross-browser net. Render-only checks
against `/`, `/c/handwoven-textiles`, `/cart`, `/search?q=shawl`,
`/collections`, `/offline`. Tests must not depend on seed data or
hit any network beyond the same-origin app — they survive both
the "catalogue empty" and "catalogue seeded" fallback paths the
buyer layouts handle.

## CSS feature audit

| Feature | Used? | Risk |
| --- | --- | --- |
| `backdrop-filter` (Tailwind `backdrop-blur-*`) | Yes — `WishlistButton` over photo | All target browsers support it. Falls back to translucent paper background (already 85% opacity), still readable. |
| `position: sticky` | Yes — cart summary, checkout summary, category filters | Universal support in target browsers. |
| `scroll-snap` (`snap-x snap-mandatory`) | Yes — `ArtisanStrip`, `RecentlyViewedStrip` | Safari 14+, Chrome 69+, Firefox 99+. Degrades gracefully to a normal scroll if unsupported. |
| `env(safe-area-inset-*)` | Yes — mobile cart/checkout bars | iOS Safari 11.2+, Chrome 69+, Firefox 65+. We already opt in via `viewportFit: "cover"`. |
| `:has(...)` | No | — |
| Container queries | No | — |
| `dvh` units | No | — |
| `:focus-visible` | Yes — global ring | Universal in target browsers. |

No fallback work needed. The Tailwind class set is conservative.

## Safari-specific notes

- **Date inputs** (`<input type="date">`, `type="datetime-local">`,
  `type="month">`) — appear on `/admin/orders` (date range),
  `/admin/collections/[id]` (schedule), `/admin/tax`,
  `/b2b/rfq/new`, `/seller/analytics`, `/seller/payouts`. Safari
  16+ renders these as a native popover; iOS Safari renders them
  as the native scroll-wheel picker. Both are accessible. Pre-16
  Safari falls back to a text input — acceptable since we don't
  ship to that version.
- **Scroll-snap** on the `ArtisanStrip` + `RecentlyViewedStrip`
  worked correctly on Safari 17 desktop + iOS during the audit;
  the `snap-mandatory` value is honoured.
- **Sticky purchase column** on `/products/[slug]` uses
  `md:sticky md:top-6 md:self-start`. Safari's sticky
  implementation requires `self-start` (or an explicit height
  override) so the rail doesn't grow past the viewport. Already
  in place.

## Known limitations

- **No automated visual regression** — Lighthouse + Playwright
  catch structural breakage; pixel diffs are a future-CI task
  (P6.C091-095 soft-launch readiness).
- **UC Browser cannot be tested in CI** — it's only available on
  Android devices. The chromium-mobile project is the closest
  approximation. If real-device testing is needed, BrowserStack
  is the standard path.
- **iOS Safari A2HS prompt** — `beforeinstallprompt` doesn't
  fire on iOS. The PWA still installs via Safari's Share menu;
  brand-voice helper copy for that path is tracked in P6.C083.

## Running locally

```sh
# Full sweep — installs missing browsers, runs every project
npx playwright install
npm run test:e2e

# Single project (fast iteration)
npx playwright test --project=webkit-mobile
npx playwright test --project=edge

# UI mode for debugging
npx playwright test --ui
```
