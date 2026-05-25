/**
 * haat / typography tokens
 *
 * Source of truth: Design System v2 §06.
 *
 * Two open-source families do all the work:
 *   • Fraunces — variable serif, weights 300/400/500 (Light to Medium). Used
 *     for headings, prices, editorial moments. We prefer lighter weights
 *     (300/400) — they give haat its quiet confidence. Heavy weights would
 *     shout.
 *   • Inter — sans-serif. Body, UI, structured data, dense dashboards.
 *   • JetBrains Mono — code, IDs, technical metadata (HS codes, UTR refs).
 *
 * Indic script families (Mukta / Noto Sans Devanagari for Hindi, Noto Sans
 * Arabic for AR) ship in Phase 1.5/2 — the loaders here are English-only.
 *
 * The CSS variables --font-fraunces, --font-inter, --font-mono are emitted by
 * the next/font loaders in app/layout.tsx and consumed by the @theme block in
 * app/globals.css.
 */

// ---------------------------------------------------------------------------
// Font family stacks (matches CSS variable names exported by next/font)
// ---------------------------------------------------------------------------

// The variables --font-fraunces, --font-inter, --font-mono are defined in
// app/globals.css @theme. next/font emits --font-*-loaded; globals.css aliases
// those into the bare names so Tailwind utilities like `font-fraunces` resolve.
export const fontFamily = {
  fraunces: "var(--font-fraunces)",
  inter: "var(--font-inter)",
  mono: "var(--font-mono)",
} as const;

export type FontFamily = keyof typeof fontFamily;

// ---------------------------------------------------------------------------
// Weights
// ---------------------------------------------------------------------------

export const fontWeight = {
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
} as const;

// ---------------------------------------------------------------------------
// Type scale (per Design System v2 §06 table)
// Each role pairs a size + weight + line-height + tracking + recommended
// family. Mobile sizes are paired where they differ.
// ---------------------------------------------------------------------------

export const typeScale = {
  // — Display / editorial moments
  hero: {
    family: "fraunces",
    size: "88px",
    sizeMobile: "56px",
    weight: 300,
    lineHeight: 0.95,
    tracking: "-3px",
  },
  h1: {
    family: "fraunces",
    size: "46px",
    sizeMobile: "32px",
    weight: 400,
    lineHeight: 1.1,
    tracking: "-1px",
  },
  h2: {
    family: "fraunces",
    size: "34px",
    sizeMobile: "28px",
    weight: 400,
    lineHeight: 1.2,
    tracking: "-0.5px",
  },
  h3: {
    family: "fraunces",
    size: "24px",
    sizeMobile: "22px",
    weight: 500,
    lineHeight: 1.3,
    tracking: "-0.3px",
  },
  h4: {
    family: "inter",
    size: "17px",
    sizeMobile: "17px",
    weight: 600,
    lineHeight: 1.3,
    tracking: "-0.1px",
  },

  // — Body
  bodyLg: {
    family: "inter",
    size: "18px",
    weight: 400,
    lineHeight: 1.7,
    tracking: "0",
  },
  body: {
    family: "inter",
    size: "16px",
    weight: 400,
    lineHeight: 1.65,
    tracking: "0",
  },
  bodySm: {
    family: "inter",
    size: "14px",
    weight: 400,
    lineHeight: 1.6,
    tracking: "0",
  },

  // — Meta / UI atoms
  caption: {
    family: "inter",
    size: "13px",
    weight: 400,
    lineHeight: 1.5,
    tracking: "0",
  },
  label: {
    family: "inter",
    size: "11px",
    weight: 600,
    lineHeight: 1.4,
    tracking: "2px",
    transform: "uppercase",
  },

  // — Special: price display (Fraunces always, never sans)
  priceDisplay: {
    family: "fraunces",
    size: "44px",
    weight: 400,
    lineHeight: 1,
    tracking: "-1px",
  },

  // — Code / technical metadata
  mono: {
    family: "mono",
    size: "13px",
    weight: 400,
    lineHeight: 1.5,
    tracking: "0",
  },
} as const;

export type TypeRole = keyof typeof typeScale;

// ---------------------------------------------------------------------------
// Tailwind font-size map (label → [size, { lineHeight, letterSpacing, weight }])
// Mirrored into globals.css @theme as `text-hero`, `text-h1`, etc.
// ---------------------------------------------------------------------------

type TailwindFontSizeEntry = readonly [
  string,
  { lineHeight: string | number; letterSpacing?: string; fontWeight?: number },
];

export const tailwindFontSizeMap = {
  hero: [
    typeScale.hero.size,
    { lineHeight: typeScale.hero.lineHeight, letterSpacing: typeScale.hero.tracking },
  ],
  h1: [
    typeScale.h1.size,
    { lineHeight: typeScale.h1.lineHeight, letterSpacing: typeScale.h1.tracking },
  ],
  h2: [
    typeScale.h2.size,
    { lineHeight: typeScale.h2.lineHeight, letterSpacing: typeScale.h2.tracking },
  ],
  h3: [
    typeScale.h3.size,
    { lineHeight: typeScale.h3.lineHeight, letterSpacing: typeScale.h3.tracking },
  ],
  h4: [
    typeScale.h4.size,
    { lineHeight: typeScale.h4.lineHeight, letterSpacing: typeScale.h4.tracking },
  ],
  "body-lg": [typeScale.bodyLg.size, { lineHeight: typeScale.bodyLg.lineHeight }],
  body: [typeScale.body.size, { lineHeight: typeScale.body.lineHeight }],
  "body-sm": [typeScale.bodySm.size, { lineHeight: typeScale.bodySm.lineHeight }],
  caption: [typeScale.caption.size, { lineHeight: typeScale.caption.lineHeight }],
  label: [
    typeScale.label.size,
    { lineHeight: typeScale.label.lineHeight, letterSpacing: typeScale.label.tracking },
  ],
  price: [
    typeScale.priceDisplay.size,
    {
      lineHeight: typeScale.priceDisplay.lineHeight,
      letterSpacing: typeScale.priceDisplay.tracking,
    },
  ],
  mono: [typeScale.mono.size, { lineHeight: typeScale.mono.lineHeight }],
} as const satisfies Record<string, TailwindFontSizeEntry>;

export type TailwindFontSizeName = keyof typeof tailwindFontSizeMap;
