/**
 * haat / motion tokens
 *
 * Source of truth: Design System v2 §13.
 *
 * Motion rules:
 *   • Easing — ALWAYS ease-out for entrances, ease-in for exits.
 *     cubic-bezier(0.16, 1, 0.3, 1) for organic feel. Never linear.
 *   • Duration — 200-300ms for UI changes. 400-600ms for page-section
 *     transitions. 800ms+ ONLY for hero animations.
 *   • Purpose — every animation must answer "what changed?" — never
 *     decoration.
 *   • Reduce motion — honour prefers-reduced-motion. All non-essential
 *     animations disabled when the user requests it.
 */

// ---------------------------------------------------------------------------
// Durations
// ---------------------------------------------------------------------------

export const duration = {
  instant: "0ms",
  fast: "150ms", // small UI feedback (button press, hover-state crossover)
  base: "200ms", // most UI changes (modal open, toast in, focus ring)
  medium: "300ms", // slide-overs, sheet panels, cart drawers
  slow: "400ms", // section-to-section page transitions
  slower: "600ms", // hero element entrances
  hero: "800ms", // hero photograph parallax, the rare grand moment
} as const;

export type Duration = keyof typeof duration;

// ---------------------------------------------------------------------------
// Easings (named in `tokens.easing` — used as transition-timing-function)
// ---------------------------------------------------------------------------

export const easing = {
  /**
   * The haat signature easing — `cubic-bezier(0.16, 1, 0.3, 1)`. Smooth
   * deceleration; feels considered, never bouncy. The default for everything
   * unless a specific reason to choose otherwise.
   */
  signature: "cubic-bezier(0.16, 1, 0.3, 1)",

  /** Standard ease-out for entrances. */
  out: "cubic-bezier(0.0, 0.0, 0.2, 1)",

  /** Standard ease-in for exits. */
  in: "cubic-bezier(0.4, 0.0, 1, 1)",

  /** Symmetric for back-and-forth animations (rare). */
  inOut: "cubic-bezier(0.4, 0.0, 0.2, 1)",

  /** Linear — used only for progress bars / opacity-only transitions. */
  linear: "linear",
} as const;

export type Easing = keyof typeof easing;

// ---------------------------------------------------------------------------
// Pre-composed transition strings for common interactions
// Usage: style={{ transition: motion.transition.button }}
// ---------------------------------------------------------------------------

export const transition = {
  button: `background-color ${duration.fast} ${easing.signature}, color ${duration.fast} ${easing.signature}, border-color ${duration.fast} ${easing.signature}, transform ${duration.fast} ${easing.signature}`,
  fade: `opacity ${duration.base} ${easing.signature}`,
  slide: `transform ${duration.medium} ${easing.signature}, opacity ${duration.medium} ${easing.signature}`,
  modal: `opacity ${duration.base} ${easing.signature}, transform ${duration.base} ${easing.signature}`,
  drawer: `transform ${duration.medium} ${easing.signature}`,
  page: `opacity ${duration.slow} ${easing.signature}`,
} as const;

// ---------------------------------------------------------------------------
// prefers-reduced-motion helpers
// ---------------------------------------------------------------------------

/**
 * CSS media query string for use in styled blocks.
 * @example
 *   @media (prefers-reduced-motion: reduce) { ... }
 */
export const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

/**
 * Returns true if the browser reports reduced-motion preference.
 * SSR-safe — returns false outside the browser.
 */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(reducedMotionQuery).matches;
}
