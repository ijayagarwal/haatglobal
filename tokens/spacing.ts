/**
 * haat / spacing tokens
 *
 * Tailwind's default spacing scale (0.25rem step) is preserved unchanged —
 * `p-4`, `gap-6`, etc. behave as Tailwind documents. This file adds SEMANTIC
 * spacing constants for common layout intents, so component code can express
 * "section padding" or "card inset" rather than re-deriving magic numbers.
 *
 * Generous whitespace is part of the editorial feel. When in doubt, choose
 * the larger value.
 *
 * Mirrored into globals.css @theme as custom `space-*` and `gap-*` extensions
 * (P1.C009) where they earn it.
 */

// ---------------------------------------------------------------------------
// Layout-level spacing (page padding, section gaps)
// ---------------------------------------------------------------------------

export const layoutSpacing = {
  pageGutterMobile: "24px", // px-6 — the breath at the screen edge on small viewports
  pageGutterTablet: "32px", // px-8
  pageGutterDesktop: "64px", // px-16 — generous, editorial
  sectionGap: "96px", // py-24 — between major page sections (Design System §09)
  sectionGapTight: "64px", // py-16 — for denser surfaces (seller dashboard, B2B forms)
  blockGap: "32px", // py-8 — between blocks within a section
} as const;

// ---------------------------------------------------------------------------
// Component-level insets
// ---------------------------------------------------------------------------

export const componentSpacing = {
  cardInset: "24px", // p-6 — card body padding, per Design System §07
  cardInsetTight: "16px", // p-4 — denser cards (seller listing rows)
  buttonInsetMd: "14px 28px", // py-3.5 px-7 — the default button shape
  buttonInsetSm: "8px 16px", // sm button
  buttonInsetLg: "18px 36px", // lg button (hero CTAs)
  formFieldHeight: "48px", // mobile-friendly tap target
  formFieldHeightSm: "36px",
  navHeight: "64px", // sticky top nav
} as const;

// ---------------------------------------------------------------------------
// Editorial spacing — used in long-form content
// ---------------------------------------------------------------------------

export const editorialSpacing = {
  paragraphGap: "16px", // mb-4 between paragraphs in long-form body
  headingGapTop: "48px", // mt-12 above headings in articles
  headingGapBottom: "16px", // mb-4 below headings
  pullQuotePadding: "48px 0", // py-12 around pull quotes
} as const;

export const spacing = {
  layout: layoutSpacing,
  component: componentSpacing,
  editorial: editorialSpacing,
} as const;
