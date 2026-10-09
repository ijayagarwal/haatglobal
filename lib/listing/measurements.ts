/**
 * Weights and dimensions — pure, client-safe.
 *
 * Sellers enter what they actually measure: a sapphire in carats, a silver
 * ring in grams to two decimals, a rug in kilograms, a pendant in
 * millimetres. We keep exactly what they typed (value + unit) for display,
 * and derive the canonical numbers the rest of the system runs on:
 *
 *   products.weight_g    — SHIPPING weight, whole grams, rounded UP and never
 *                          below 1 g (a 0.25 ct stone still ships in a
 *                          parcel; carriers bill in 500 g slabs regardless).
 *   products.*_cm        — dimensions in centimetres, two decimals.
 *
 * Unit factors are exact international definitions (1 ct = 200 mg exactly;
 * 1 oz = 28.349523125 g; 1 lb = 453.59237 g; 1 in = 2.54 cm).
 */

export const WEIGHT_UNITS = ["g", "kg", "mg", "ct", "oz", "lb"] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

export const GRAMS_PER: Record<WeightUnit, number> = {
  g: 1,
  kg: 1000,
  mg: 0.001,
  ct: 0.2,
  oz: 28.349523125,
  lb: 453.59237,
};

export const WEIGHT_UNIT_LABELS: Record<WeightUnit, string> = {
  g: "grams (g)",
  kg: "kilograms (kg)",
  mg: "milligrams (mg)",
  ct: "carats (ct)",
  oz: "ounces (oz)",
  lb: "pounds (lb)",
};

export const DIMENSION_UNITS = ["cm", "mm", "in"] as const;
export type DimensionUnit = (typeof DIMENSION_UNITS)[number];

export const CM_PER: Record<DimensionUnit, number> = { cm: 1, mm: 0.1, in: 2.54 };

/** Heaviest single piece we accept, in grams (matches the parcel ceiling). */
export const MAX_WEIGHT_G = 70_000;
/** Largest single dimension we accept, in cm. */
export const MAX_DIMENSION_CM = 1000;

export function isWeightUnit(u: unknown): u is WeightUnit {
  return typeof u === "string" && (WEIGHT_UNITS as readonly string[]).includes(u);
}
export function isDimensionUnit(u: unknown): u is DimensionUnit {
  return typeof u === "string" && (DIMENSION_UNITS as readonly string[]).includes(u);
}

/** Exact grams for a weight. */
export function toGrams(value: number, unit: WeightUnit): number {
  return value * GRAMS_PER[unit];
}

/**
 * Shipping weight in whole grams: rounded UP (a parcel is never lighter than
 * its contents), minimum 1. Tiny float noise is trimmed first so 1.000000001
 * doesn't become 2 g.
 */
export function shippingGrams(value: number, unit: WeightUnit): number {
  const g = toGrams(value, unit);
  if (!Number.isFinite(g) || g <= 0) return 0;
  return Math.max(1, Math.ceil(Number(g.toFixed(6))));
}

/** Centimetres, two decimals, for a dimension in any unit. */
export function toCm(value: number, unit: DimensionUnit): number {
  return Math.round(value * CM_PER[unit] * 100) / 100;
}

/** A stored cm value shown back in the seller's unit (trimmed decimals). */
export function fromCm(cm: number, unit: DimensionUnit): number {
  return Number((cm / CM_PER[unit]).toFixed(unit === "in" ? 2 : unit === "mm" ? 1 : 2));
}

function trim(n: number, maxDecimals: number): string {
  return Number(n.toFixed(maxDecimals)).toLocaleString("en-US", {
    maximumFractionDigits: maxDecimals,
  });
}

/**
 * Buyer-facing weight. Carats keep carats (gem buyers think in them) with
 * grams alongside; everything else reads in the unit the seller chose.
 *   (1.25, "ct") → "1.25 ct (0.25 g)"   (450, "g") → "450 g"
 */
export function formatWeight(value: number, unit: WeightUnit): string {
  const main = `${trim(value, 4)} ${unit}`;
  if (unit === "ct" || unit === "mg") return `${main} (${trim(toGrams(value, unit), 3)} g)`;
  if (unit === "oz" || unit === "lb") return `${main} (${trim(toGrams(value, unit), 0)} g)`;
  return main;
}

/** "12 × 8 × 0.6 cm" in the seller's unit; skips missing sides. */
export function formatDimensions(
  cm: { lengthCm: number | null; widthCm: number | null; heightCm: number | null },
  unit: DimensionUnit,
): string | null {
  const sides = [cm.lengthCm, cm.widthCm, cm.heightCm].filter(
    (v): v is number => typeof v === "number" && v > 0,
  );
  if (sides.length === 0) return null;
  return `${sides.map((s) => trim(fromCm(s, unit), 2)).join(" × ")} ${unit}`;
}
