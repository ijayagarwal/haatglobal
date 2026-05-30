/**
 * Export Readiness Score (ERS).
 *
 * Developer Build Spec §10.2.
 *
 * One small, calm 0–100 number that tells a seller (and a discerning buyer)
 * how export-ready a listing actually is. The number is the sum of items
 * the listing has handled — HS code, weight, dims, GI tag, etc. — out of
 * 100. The breakdown is rendered next to it via the existing
 * <ExportReadinessScore /> component (Design System §07).
 *
 * Pure function: same product row in, same score + breakdown out. Called
 * synchronously on every write that could change inputs (publish, edits,
 * media add/remove via the publish-time recompute). A nightly recompute
 * lands at P4 with BullMQ — until then, the per-write path is enough.
 *
 * Item weights add to 100 exactly. If you tune them, keep that invariant
 * (the test suite asserts it).
 */

const POINTS = {
  titleSpecific: 5, // title is at least 30 chars (avoids "Shawl")
  descriptionRich: 10, // >= 200 chars
  hsCode: 10, // 4-8 digit HS code present
  weight: 5,
  dimensions: 5,
  basePrice: 10,
  category: 10,
  primaryPhoto: 10, // at least one photo
  multiplePhotos: 10, // at least 3 photos
  manyPhotos: 5, // at least 5 photos
  shipToCountries: 5, // at least one declared ship-to country
  giTag: 10, // GI-certified + region named
  searchTags: 5, // AI suggested at least 3 tags
  // Third-party certifications (ISO/FSSAI/Fair Trade/etc.) are an MVP gap —
  // most sellers won't carry them. We don't reward their absence and avoid
  // padding ERS with a near-zero item; revisit when the cert flow lands.
} as const;

const POINTS_TOTAL = Object.values(POINTS).reduce((s, v) => s + v, 0);
if (POINTS_TOTAL !== 100) {
  // Compile-time-ish guard: this would fail loudly at module-load if someone
  // tunes the weights and forgets to balance them. Keep this.
  throw new Error(`ERS weights must sum to 100 (got ${POINTS_TOTAL}).`);
}

export const ERS_MAX = 100;

export type ErsBreakdownItem = {
  key: keyof typeof POINTS;
  label: string;
  earned: number;
  max: number;
  met: boolean;
};

export type ErsResult = {
  score: number;
  breakdown: ErsBreakdownItem[];
};

export type ErsInput = {
  titleEn: string | null;
  descriptionEn: string | null;
  hsCode: string | null;
  weightG: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  basePriceInr: number | null;
  categoryId: string | null;
  giTagCertified: boolean;
  giTagRegion: string | null;
  shipToCountryCodes: string[] | null;
  photoCount: number;
  searchTags: string[] | undefined;
};

export function computeExportReadinessScore(input: ErsInput): ErsResult {
  const items: ErsBreakdownItem[] = [];

  function add(key: keyof typeof POINTS, label: string, met: boolean, partial?: number): void {
    const max = POINTS[key];
    const earned = met ? max : (partial ?? 0);
    items.push({ key, label, earned, max, met });
  }

  // Title — looser threshold (10 chars min in the editor, 30 to call it
  // specific). Avoids rewarding "Shawl" while not punishing tight titles.
  add(
    "titleSpecific",
    "Title is specific",
    Boolean(input.titleEn && input.titleEn.trim().length >= 30),
  );

  add(
    "descriptionRich",
    "Description ≥ 200 chars",
    Boolean(input.descriptionEn && input.descriptionEn.trim().length >= 200),
  );

  add("hsCode", "HS code on file", Boolean(input.hsCode && /^[0-9]{4,8}$/.test(input.hsCode)));

  add("weight", "Weight set", typeof input.weightG === "number" && input.weightG > 0);

  add(
    "dimensions",
    "Dimensions set",
    typeof input.lengthCm === "number" &&
      typeof input.widthCm === "number" &&
      typeof input.heightCm === "number" &&
      input.lengthCm > 0 &&
      input.widthCm > 0 &&
      input.heightCm > 0,
  );

  add(
    "basePrice",
    "INR price set",
    typeof input.basePriceInr === "number" && input.basePriceInr > 0,
  );

  add("category", "Primary category set", Boolean(input.categoryId));

  // Photos: tiered. 1+ earns the first 10; 3+ earns another 10; 5+ earns the
  // final 5. Stops at 5 so a 50-photo album doesn't outrank a beautifully-
  // shot triple.
  add("primaryPhoto", "At least one photo", input.photoCount >= 1);
  add("multiplePhotos", "3+ photos", input.photoCount >= 3);
  add("manyPhotos", "5+ photos", input.photoCount >= 5);

  add(
    "shipToCountries",
    "Ship-to countries declared",
    Boolean(input.shipToCountryCodes && input.shipToCountryCodes.length > 0),
  );

  add(
    "giTag",
    "GI-certified (with region)",
    Boolean(input.giTagCertified && input.giTagRegion && input.giTagRegion.trim().length > 0),
  );

  add(
    "searchTags",
    "Search tags present (3+)",
    Boolean(input.searchTags && input.searchTags.length >= 3),
  );

  const score = items.reduce((sum, item) => sum + item.earned, 0);
  return { score, breakdown: items };
}

/**
 * Map an internal ErsBreakdownItem into the shape the
 * <ExportReadinessScore /> component renders. Same data, narrower surface.
 */
export function ersBreakdownForUi(
  items: ErsBreakdownItem[],
): Array<{ label: string; earned: number; max: number }> {
  return items.map((i) => ({ label: i.label, earned: i.earned, max: i.max }));
}
