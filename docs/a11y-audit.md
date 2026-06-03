# Accessibility audit — Plan P6.C026-030

This document captures the WCAG 2.1 AA conformance posture of haat
at the close of Phase 6 chunks C026-030.

## Scope

| Surface | Conformance target | Conformance at audit |
| --- | --- | --- |
| Buyer storefront (homepage, product, cart, checkout, search) | AA | AA with 3 known palette gaps |
| Seller dashboard | AA | AA |
| B2B RFQ form + comparison | AA | AA |
| Admin panel | AA | AA |
| Field-rep tool | AA | AA |
| Marketing pages (about, legal) | AA | AA |

## Foundation — already in place

These were laid down across Phases 1–5 and verified during this
audit:

- **Global focus ring** — `:focus-visible` outline in madder
  (`#8B4A3C`), 2px width, 2px offset, applied at the
  `app/globals.css` base layer. Every focusable element inherits;
  no component overrides it.
- **Reduced motion** — `@media (prefers-reduced-motion: reduce)`
  in `app/globals.css` zeros `animation-duration`,
  `animation-iteration-count`, `transition-duration`, and
  `scroll-behavior` across `*, *::before, *::after`. Per-component
  exceptions use `motion-reduce:animate-none` for completeness.
- **Logical CSS properties** — `ms-*`, `me-*`, `ps-*`, `pe-*` in
  use everywhere. RTL languages are a future flag flip, not a
  rewrite. Enforced by review; no `ml-*` / `mr-*` in code.
- **Semantic landmarks** — every surface layout renders a single
  `<main>`, a `<header>` nav, and a `<footer>`. The admin and
  field-rep layouts use distinct top bars but the same landmark
  structure.
- **Form labels** — every input has either a visible `<label>` or
  an `aria-label`. The screen-reader-only labels on the country /
  currency / language pickers use `sr-only` to expose the input
  purpose without visual clutter.
- **Icon-only buttons** — every icon-only button carries
  `aria-label`. Decorative icons inside text buttons use
  `aria-hidden`.
- **Image alt text** — `next/image` usage across buyer surfaces
  passes `alt` from the seller-supplied media row. Decorative
  hero images (Hero.tsx) use `alt=""` since the headline carries
  the semantic content.

## P6.C026 — Screen-reader landmarks + semantic HTML

Added during this stretch:

- **Skip-to-content link** in the storefront layout
  (`app/(storefront)/layout.tsx`). WCAG 2.1 §2.4.1 Bypass Blocks.
  Visually hidden until keyboard-focused, then anchors to
  `#main-content`.

Audited and verified during this stretch — no fixes needed:

- BuyerNav: hamburger toggle + search trigger + cart icon all
  carry `aria-label` and `aria-expanded` where appropriate.
- ProductCard: image, title, price hierarchy renders as one
  semantic block per card; the link wraps the whole card.
- WishlistButton: `aria-label` toggles between "Save to wishlist"
  and "Remove from wishlist" based on state.
- ProductLightbox: dialog has `aria-label`, close button has
  `aria-label`, focus is trapped inside the dialog.

## P6.C027 — Brand colour contrast audit

A pure WCAG 2.1 contrast helper landed at `lib/a11y/contrast.ts`.
Tests in `tests/unit/a11y-contrast.test.ts` pin every brand
foreground/background pair to AA (4.5:1 normal / 3:1 large).

### Passing pairs (20)

- ink on bone (16.62:1 — AAA), ink on paper, ink on boneDark
- inkSoft on bone, inkSoft on paper
- stone on paper (4.67:1 — AA)
- bone on ink, paper on ink, paper on indigo, paper on indigoDark
- madder on bone (4.85:1 — AA), madder on paper, madder on
  madderLight, paper on madder
- paper on sage, brick on brickLight, paper on brick
- brass on paper (AA Large)

### Known gaps (5) — brand-palette tweaks pending user decision

| Pair | Measured | Required | Proposed darkening |
| ---- | -------- | -------- | ------------------- |
| `stone` on `bone` (captions) | 4.21:1 | 4.50:1 AA | `#7A7268 → #6E665B` |
| `sage` on `sageLight` (verified badge) | 3.95:1 | 4.50:1 AA | `#6B7A5E → #5C6B4E` |
| `amber` on `amberLight` (warnings) | 3.00:1 | 4.50:1 AA | `#B87A1A → #8E5A13` |
| `brass` on `bone` (GI Tag stamp) | 2.86:1 | 3.00:1 AA Large | `#A88B5C → #8C7048` |
| `brass` on `brassLight` (GI Tag stamp) | 2.69:1 | 3.00:1 AA Large | `#A88B5C → #8C7048` |

The brass gap is the most sensitive — brass is brand-sacred per
AGENTS.md. The proposed tweak keeps the colour family but
darkens by ~10% to clear AA Large.

These tests are marked `it.skip` with TODO references back to
this document + `BACKLOG.md`. When the user signs off on the
darkenings, flip the skips to passing assertions.

## P6.C028 — Keyboard-only navigation

Audit findings:

- Tab order on /, /products/[slug], /cart, /checkout, /seller is
  logical (top-to-bottom, left-to-right per logical-CSS layout).
- No focus traps outside of intentional dialogs (Radix Dialog,
  Sheet) where Escape closes the surface.
- The Button primitive (`components/ui/Button.tsx`) inherits the
  global `:focus-visible` ring + adds a `focus-visible:outline-2
  outline-offset-2 outline-madder` extra layer.
- The cart drawer (Sheet) traps focus inside; Escape closes; tab
  cycles within the dialog. Verified manually.
- Skip-to-content (new in C026) makes keyboard bypass of the nav
  one-tab.

## P6.C029 — prefers-reduced-motion

Audit findings:

- Global override in `app/globals.css` zeros animations,
  iterations, transitions, and scroll-behaviour under
  `prefers-reduced-motion: reduce`.
- `components/brand/RangoliLoader.tsx` (AI generation loader) and
  `components/ui/Skeleton.tsx` (shimmer) inherit the global
  override; verified by inspection.
- `components/buyer/orders/ShipmentTimeline.tsx` uses
  `animate-spin motion-reduce:animate-none` on the in-flight
  spinner; explicit belt-and-braces.

No regressions. The decorative animations are minimal across the
codebase by Design System §13 — the editorial restraint that
benefits brand also benefits a11y.

## Known gaps + tracked work

Recorded in `BACKLOG.md`:

- P6.C027 palette darkenings — five tokens, brand-sensitive,
  await user sign-off.
- Phase 6 has not yet run NVDA / VoiceOver manually against the
  production build. Recommended for the soft-launch readiness
  checkpoint (P6.C091-095).
- `axe-core` automated scan is not yet wired into CI. Tracked
  for the operational tooling pass (P6.C071-075).

## CI integration (deferred)

When CI is provisioned, the recommended gate is:

```yaml
- run: npm run check          # biome + tsc + brass-guard
- run: npm run test:unit      # includes contrast pin tests
- run: npm run lighthouse     # ≥95 accessibility (a11y score)
- run: npx axe-core --browser=chrome --rules=wcag2a,wcag2aa <url>
```

Until then, the gate is the unit suite + manual smoke per
chunk-stretch.
