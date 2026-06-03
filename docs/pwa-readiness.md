# PWA readiness — Plan P6.C036-040

Captures the installable-PWA + offline posture of haat at the
close of Phase 6 chunks C036-040.

## What's installable

- **Web App Manifest** at `/manifest.webmanifest`, defined in
  `app/manifest.ts`. Includes `id`, `scope`, `lang`, `dir`,
  `categories`, three home-screen shortcuts, and an SVG icon
  served as both `purpose: "any"` and `purpose: "maskable"` so
  Android can render a safe-zoned launcher icon.
- **Service worker** at `/sw.js`. Hand-rolled, no Workbox dep.
  Registered from `components/shared/PwaInstallPrompt.tsx`
  client-side on every page load.
- **Apple touch icon** dynamic at `/apple-icon` (from
  `app/apple-icon.tsx`) — draws the haat dot mark at 180×180.
- **Theme + background color** `#F5F1EA` (bone) so the system
  chrome continues the canvas through the install dialog and
  splash screen.

## Service worker strategies

| Request | Strategy | Cache |
| --- | --- | --- |
| Navigations (HTML) | network-first, falls back to `/offline` | `haat-shell-v1` |
| `/_next/static/*`, `/_next/image/*`, fonts, icon | cache-first + background refresh | `haat-runtime-v1` |
| Cross-origin (Supabase Storage, etc.) | bypass — browser handles | — |
| Non-GET | bypass | — |

Bumping the `CACHE_VERSION` constant in `public/sw.js` purges all
older caches on activate.

## Offline experience

`/offline` is a Server Component at `app/offline/page.tsx`. The
SW pre-caches it during the `install` handler so a navigation to
*any* URL when offline still renders the brand-voice "The haat is
waiting for you to reconnect." view instead of the browser's
default error chrome.

The cart store + wishlist are localStorage-backed (cart) and
server-synced when authed (wishlist), so user state survives an
offline interlude.

## A2HS prompt timing

The `beforeinstallprompt` event fires on Android Chrome and Edge
when the install criteria are met (manifest + SW + HTTPS). The
prompt is gated through `lib/pwa/install-gate.ts`:

- Visitor must have had `≥2` sessions (tracked in localStorage
  `haat:pwa:sessions`)
- Must not have dismissed within `30` days (tracked in
  `haat:pwa:dismissedAt`)

Both gates are exercised by `tests/unit/pwa-install-gate.test.ts`
(8 tests covering boundary conditions).

When the gate opens, a `<dialog role="dialog">` slides in at the
bottom-end of the viewport with the brand-voice copy: "Keep haat
one tap away — Install haat to your home screen. Same shop,
faster open, works on a flaky connection." Two CTAs: **Install**
(fires the deferred prompt) and **Not now** (sets the dismiss
timestamp).

On iOS Safari the event doesn't fire — Apple requires the user to
tap the Share menu → "Add to Home Screen" manually. Brand-voice
helper copy for iOS lands as a separate task in P6.C083 (final
icon-set polish).

## Mobile responsive posture

Audited during C036:

- `viewportFit: "cover"` + `env(safe-area-inset-*)` utilities are
  the foundation in `app/globals.css` — fixed bottom bars
  (mobile checkout buy bar, cart drawer) sit above the iOS home
  indicator.
- Logical CSS properties (`ms-*`, `me-*`, `ps-*`, `pe-*`,
  `text-start`, `text-end`) are now enforced by
  `scripts/check-logical-css.mjs` in `npm run check` (P6.C033),
  so a future RTL flag flip won't have to retrofit physical
  spacing.
- Hit-target audit on icon-only buttons (cart icon, wishlist
  heart, currency picker, hamburger): all are ≥ 40×40 with
  `aria-label`.
- Cross-browser table audit (P6.C033) eliminated `text-left`
  shortcuts on seller-dashboard tables.

Visual regressions across 360 / 414 / 768 viewports are a
future-CI item. The structural guards above keep the worst
classes of regression out at PR time.

## Running locally

```sh
npm run build && npm run start   # SW only registers on prod build
# Open http://localhost:3000 on the LAN from a phone
# DevTools → Application → Service Workers + Manifest to verify
```

## Backlog

- iOS A2HS helper copy + Share-menu hint — P6.C083
- Final icon set (PNG raster) — P6.C083
- Workbox migration if cache strategies need more knobs — defer
- Background sync for offline cart adds — defer (Phase 2)
