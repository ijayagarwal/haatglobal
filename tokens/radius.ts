/**
 * haat / radius tokens
 *
 * Source of truth: Design System v2 §07.
 *
 * Per Design System §07 buttons:
 *   "Radius: 3px — squared and editorial. Avoid pill buttons (too casual) and
 *    right angles (too brutalist)."
 *
 * Scale is deliberately small. We use roundness sparingly — sharp edges keep
 * haat's editorial feel. Pill radius is reserved for badges/chips/pills only.
 */

export const radius = {
  none: "0px",
  xs: "2px", // GI Tag stamps (squared, almost stamp-like)
  sm: "3px", // buttons — the haat default
  md: "4px", // form fields, inputs, dropdowns
  lg: "6px", // cards, modals, sheet panels
  xl: "8px", // editorial blocks, callouts
  pill: "9999px", // chips, badges, tier badges, filter pills
} as const;

export type Radius = keyof typeof radius;

// ---------------------------------------------------------------------------
// Semantic radius assignments — components reference these by intent
// ---------------------------------------------------------------------------

export const semanticRadius = {
  button: radius.sm,
  input: radius.md,
  card: radius.lg,
  modal: radius.lg,
  badge: radius.pill,
  chip: radius.pill,
  giStamp: radius.xs,
  image: radius.xs, // product photos — barely rounded
} as const;

export type SemanticRadius = keyof typeof semanticRadius;
