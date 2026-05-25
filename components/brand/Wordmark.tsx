/**
 * <Wordmark /> — haat's brand mark, three variants.
 *
 * Source of truth: Design System v2 §04.
 *
 * Rules (enforced by props):
 *   • Always lowercase. Never "Haat" or "HAAT".
 *   • Always Fraunces, weight 300 (Light) or 400 (Regular).
 *   • Always ink on bone, OR bone on ink (inverse). No coloured wordmarks.
 *   • Minimum size 18px on screen. Below that, prefer the dot mark.
 *   • Never with tagline lockup beneath, never outlined, never stretched.
 *
 * Variants:
 *   • full    "haat" — primary, used everywhere there's room
 *   • compact "h." — for favicons, narrow contexts; optional madder dot
 *   • dot     ink circle + tiny madder accent — smallest contexts
 */

import type { ComponentPropsWithoutRef } from "react";

type Tone = "ink" | "inverse";
type Variant = "full" | "compact" | "dot";

export type WordmarkProps = {
  variant?: Variant;
  /** Visual height in pixels. Defaults: full=44, compact=44, dot=32 */
  size?: number;
  /** ink (on bone) or inverse (on ink). */
  tone?: Tone;
  /** Optional madder accent dot on the compact variant. Ignored elsewhere. */
  accent?: boolean;
  /** Accessible label override (defaults to "haat"). */
  ariaLabel?: string;
} & Omit<ComponentPropsWithoutRef<"span">, "children">;

const FONT_FAMILY = "var(--font-fraunces)";
const TRACKING = "-0.04em"; // -4 to -6px at large sizes; em-based so it scales

export function Wordmark({
  variant = "full",
  size,
  tone = "ink",
  accent = false,
  ariaLabel = "haat",
  className,
  style,
  ...rest
}: WordmarkProps) {
  const fg = tone === "ink" ? "var(--color-ink)" : "var(--color-bone)";

  if (variant === "dot") {
    const px = size ?? 32;
    const accentPx = Math.max(4, Math.round(px * 0.22));
    return (
      <span
        role="img"
        aria-label={ariaLabel}
        className={className}
        style={{
          display: "inline-block",
          position: "relative",
          width: px,
          height: px,
          ...style,
        }}
        {...rest}
      >
        <span
          aria-hidden
          style={{
            display: "block",
            width: px,
            height: px,
            borderRadius: "50%",
            backgroundColor: tone === "ink" ? "var(--color-ink)" : "var(--color-bone)",
          }}
        />
        <span
          aria-hidden
          style={{
            position: "absolute",
            right: Math.round(px * 0.14),
            bottom: Math.round(px * 0.14),
            width: accentPx,
            height: accentPx,
            borderRadius: "50%",
            backgroundColor: "var(--color-madder)",
          }}
        />
      </span>
    );
  }

  if (variant === "compact") {
    const px = size ?? 44;
    return (
      <span
        role="img"
        aria-label={ariaLabel}
        className={className}
        style={{
          display: "inline-flex",
          alignItems: "baseline",
          fontFamily: FONT_FAMILY,
          fontWeight: 400,
          fontSize: px,
          lineHeight: 1,
          letterSpacing: TRACKING,
          color: fg,
          ...style,
        }}
        {...rest}
      >
        h
        <span aria-hidden style={{ color: accent ? "var(--color-madder)" : fg }}>
          .
        </span>
      </span>
    );
  }

  // Full
  const px = size ?? 44;
  return (
    <span
      role="img"
      aria-label={ariaLabel}
      className={className}
      style={{
        display: "inline-block",
        fontFamily: FONT_FAMILY,
        fontWeight: 300,
        fontSize: px,
        lineHeight: 1,
        letterSpacing: TRACKING,
        color: fg,
        // 1× cap-height clear space is enforced by callers; we just render the mark.
        ...style,
      }}
      {...rest}
    >
      haat
    </span>
  );
}
