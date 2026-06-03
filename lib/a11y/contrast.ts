/**
 * WCAG contrast utilities — Plan P6.C027.
 *
 * Pure helpers that compute relative luminance + contrast ratio
 * per WCAG 2.1 §1.4.3 + 1.4.11. No DOM, no canvas — feeds the
 * unit tests that pin every brand token foreground/background
 * pair to AA.
 *
 *   AA normal text  ≥ 4.5:1
 *   AA large text   ≥ 3.0:1   (18pt+ or 14pt+ bold)
 *   AAA normal text ≥ 7.0:1
 *   AA non-text     ≥ 3.0:1   (UI components, icons)
 *
 * The brand spec mandates AA across buyer surfaces (Build Spec
 * §17.2). The "guest" colours — madder, brass — get tighter
 * scrutiny since they only ever appear on bone/paper.
 */

export type Rgb = { r: number; g: number; b: number };

/** Parse a #RGB / #RRGGBB hex string into 0–255 channels. */
export function parseHex(hex: string): Rgb {
  const cleaned = hex.replace(/^#/, "").trim().toLowerCase();
  if (cleaned.length === 3) {
    return {
      r: Number.parseInt(cleaned[0]! + cleaned[0]!, 16),
      g: Number.parseInt(cleaned[1]! + cleaned[1]!, 16),
      b: Number.parseInt(cleaned[2]! + cleaned[2]!, 16),
    };
  }
  if (cleaned.length !== 6) {
    throw new Error(`parseHex: invalid hex "${hex}"`);
  }
  return {
    r: Number.parseInt(cleaned.slice(0, 2), 16),
    g: Number.parseInt(cleaned.slice(2, 4), 16),
    b: Number.parseInt(cleaned.slice(4, 6), 16),
  };
}

/**
 * Relative luminance per WCAG 2.1 §relative-luminance — sRGB
 * gamma decode, then Rec. 709 luminance weights.
 */
export function relativeLuminance(c: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

/**
 * Contrast ratio per WCAG 2.1 §contrast-ratio. Symmetric — order
 * of arguments doesn't matter. Range: 1 (identical) to 21
 * (black on white).
 */
export function contrastRatio(a: string | Rgb, b: string | Rgb): number {
  const la = relativeLuminance(typeof a === "string" ? parseHex(a) : a);
  const lb = relativeLuminance(typeof b === "string" ? parseHex(b) : b);
  const [lighter, darker] = la >= lb ? [la, lb] : [lb, la];
  return (lighter + 0.05) / (darker + 0.05);
}

export type WcagLevel = "AA" | "AAA";
export type TextSize = "normal" | "large";

const THRESHOLDS: Record<WcagLevel, Record<TextSize, number>> = {
  AA: { normal: 4.5, large: 3 },
  AAA: { normal: 7, large: 4.5 },
};

/**
 * Boolean pass/fail for a (fg, bg) pair against a WCAG threshold.
 * Defaults to AA normal text (4.5:1).
 */
export function passes(
  foreground: string | Rgb,
  background: string | Rgb,
  opts: { level?: WcagLevel; size?: TextSize } = {},
): boolean {
  const level = opts.level ?? "AA";
  const size = opts.size ?? "normal";
  return contrastRatio(foreground, background) >= THRESHOLDS[level][size];
}

/** Round a contrast ratio to two decimals for readable assertions. */
export function roundContrast(n: number): number {
  return Math.round(n * 100) / 100;
}
