/**
 * haat / colour tokens
 *
 * Source of truth: Design System v2 §05.
 *
 * India lives in the colour NAMES (madder, brass, indigo, sage) — never in the
 * saturation. The palette is intentionally muted; product photography provides
 * the colour on every page. The UI frames; it does not compete.
 *
 * Hard rules (enforced by code review and by lint where possible):
 *   • Brass (#A88B5C and its tint) is RESERVED for GI Tag stamps. Never reuse
 *     it for buttons, decoration, or any other component.
 *   • Madder is a guest, never a host. Use for accents, hover states, the
 *     wordmark dot — never as a section background or primary CTA.
 *   • Ink (not pure black) is the buyer primary CTA. Indigo is the B2B primary
 *     CTA. Madder is never a CTA colour.
 *   • No gradients. No saturated saffron. No pure black.
 *
 * This file is mirrored in app/globals.css via `@theme inline` (P1.C009) so
 * every token becomes both a typed TS export AND a Tailwind utility class.
 */

// ---------------------------------------------------------------------------
// Raw palette
// ---------------------------------------------------------------------------

export const palette = {
  // — Neutrals · the canvas (80% of every page lives here)
  bone: "#F5F1EA", // warm off-white base; the default page background
  boneDark: "#EEEAE0", // slightly deeper bone for striped sections, banners
  paper: "#FFFFFF", // pure white; cards and modals that need to lift off bone
  mist: "#D4CFC4", // borders, dividers, disabled surfaces — quiet
  stone: "#7A7268", // secondary text, captions, metadata (warm grey)
  ink: "#14110C", // primary text + wordmark; a warm near-black, not pure
  inkSoft: "#2A2620", // softer ink for long-form body where #14110C feels heavy

  // — Brand depth
  indigo: "#2A3D5C", // primary CTA on B2B surfaces; brand depth moments
  indigoDark: "#1B2940", // hover / pressed for indigo CTA
  indigoLight: "#E8ECF2", // tinted background for indigo emphasis blocks

  // — Warm accents (USED SPARINGLY)
  madder: "#8B4A3C", // editorial accents, hover states, wordmark dot variant
  madderLight: "#F5E8E4", // tint for callouts, focus rings, gentle emphasis
  clay: "#B07355", // softer cousin of madder; secondary warm
  clayLight: "#F4E7DE", // category-page hero tints

  // — RESERVED (GI Tag stamps only — never repurpose)
  brass: "#A88B5C", // border + uppercase Fraunces text on GI Tag stamps
  brassLight: "#F2EAD8", // faint fill behind GI Tag stamps

  // — Functional (minimal use)
  sage: "#6B7A5E", // verified / success states; muted green, never neon
  sageLight: "#ECEFE6", // tinted success backgrounds
  amber: "#B87A1A", // warnings; restrained, never alarming
  amberLight: "#F7E9CC", // warning backgrounds
  brick: "#A8423A", // errors only; used very sparingly
  brickLight: "#F5E0DE", // error backgrounds

  // — Pure black / white escape hatches (avoid in practice)
  black: "#000000", // only for OG images and raw asset overlays
  white: "#FFFFFF", // alias of paper; named for clarity in some contexts
  transparent: "transparent",
  currentColor: "currentColor",
} as const;

export type PaletteToken = keyof typeof palette;
export type PaletteValue = (typeof palette)[PaletteToken];

// ---------------------------------------------------------------------------
// Semantic role mappings
// Components should prefer semantic tokens over raw palette where intent is
// clear. Raw palette is fine where the choice is deliberately stylistic.
// ---------------------------------------------------------------------------

export const semanticColors = {
  bg: {
    canvas: palette.bone, // default page background
    canvasDarker: palette.boneDark, // banner / strip sections
    surface: palette.paper, // cards, modals, popovers
    surfaceMuted: palette.boneDark, // disabled / inactive cards
    inverse: palette.ink, // ink-on-paper sections (footers, dark hero)
  },
  text: {
    primary: palette.ink, // body, headings, wordmark
    secondary: palette.stone, // captions, metadata, helper text
    soft: palette.inkSoft, // long-form prose where pure ink is heavy
    inverse: palette.bone, // text on ink-backgrounded sections
    accent: palette.madder, // editorial accents, pull quotes
    success: palette.sage, // verified / success microcopy
    warning: palette.amber,
    error: palette.brick,
    link: palette.ink, // links default to ink with underline — restrained
  },
  border: {
    default: palette.mist, // hairlines, card borders
    strong: palette.stone, // emphasised dividers
    focus: palette.madder, // focus ring (2px madder + 2px offset)
    success: palette.sage,
    warning: palette.amber,
    error: palette.brick,
    inverse: palette.bone, // borders on ink surfaces
  },
  // CTAs — strict semantic mapping enforced at component layer
  cta: {
    buyerPrimary: { bg: palette.ink, fg: palette.paper }, // editorial buyer CTAs
    b2bPrimary: { bg: palette.indigo, fg: palette.paper }, // business-grade CTAs
    secondary: { bg: palette.paper, fg: palette.ink, border: palette.ink },
    ghost: { bg: palette.transparent, fg: palette.ink }, // inline underlined links
  },
  // Reserved tokens — DO NOT use outside their intended component
  reserved: {
    giStamp: {
      border: palette.brass,
      fg: palette.brass,
      bg: palette.brassLight,
    },
  },
  // Functional / status
  status: {
    verifiedBg: palette.sageLight,
    verifiedFg: palette.sage,
    tradeBg: palette.indigo,
    tradeFg: palette.paper,
  },
} as const;

export type SemanticColorPath = typeof semanticColors;

// ---------------------------------------------------------------------------
// Tailwind utility name mapping
// These names appear as `bg-bone`, `text-ink`, `border-mist`, etc.
// Mirrored in app/globals.css @theme inline (P1.C009).
// ---------------------------------------------------------------------------

export const tailwindColorMap = {
  bone: palette.bone,
  "bone-d": palette.boneDark,
  paper: palette.paper,
  mist: palette.mist,
  stone: palette.stone,
  ink: palette.ink,
  "ink-soft": palette.inkSoft,
  indigo: palette.indigo,
  "indigo-d": palette.indigoDark,
  "indigo-l": palette.indigoLight,
  madder: palette.madder,
  "madder-l": palette.madderLight,
  clay: palette.clay,
  "clay-l": palette.clayLight,
  brass: palette.brass,
  "brass-l": palette.brassLight,
  sage: palette.sage,
  "sage-l": palette.sageLight,
  amber: palette.amber,
  "amber-l": palette.amberLight,
  brick: palette.brick,
  "brick-l": palette.brickLight,
} as const;

export type TailwindColorName = keyof typeof tailwindColorMap;
