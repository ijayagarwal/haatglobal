/**
 * Counterfeit keyword scanner.
 *
 * Developer Build Spec §15.3. Catches listings that name a recognised
 * luxury / global brand the seller almost certainly cannot license —
 * "Gucci-inspired", "LV monogram bag", "Rolex-style" — and routes them
 * to the same review queue restricted goods land in.
 *
 * Image-based detection (reverse-image search, perceptual hashing against
 * a brand library) is deferred to Phase 1.5 per user direction. The
 * keyword pass alone catches the obvious cases. False positives are
 * acceptable here — admin clears the queue and the seller gets unblocked
 * within hours.
 */

import data from "@/data/protected-brands.json";

export type ProtectedBrand = {
  name: string;
  aliases?: string[];
};

export type CounterfeitScanInput = {
  titleEn: string | null;
  descriptionEn: string | null;
};

export type CounterfeitScanHit = {
  brand: string;
  matched: string;
};

export type CounterfeitScanResult = {
  flagged: boolean;
  hits: CounterfeitScanHit[];
  reasons: string[];
};

const BRANDS: ProtectedBrand[] = (data as { brands: ProtectedBrand[] }).brands;

const COMPILED: Array<{
  brand: ProtectedBrand;
  patterns: Array<{ phrase: string; regex: RegExp }>;
}> = BRANDS.map((b) => {
  const phrases = [b.name, ...(b.aliases ?? [])];
  return {
    brand: b,
    patterns: phrases.map((p) => ({
      phrase: p,
      regex: new RegExp(`\\b${escapeRegex(p)}\\b`, "i"),
    })),
  };
});

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function scanCounterfeit(input: CounterfeitScanInput): CounterfeitScanResult {
  // Same hyphen-normalisation as scanRestrictedGoods so "Gucci-inspired"
  // and "Louis-Vuitton-style" match without per-brand alias bloat.
  const text = [input.titleEn, input.descriptionEn]
    .filter((s): s is string => Boolean(s) && (s as string).trim().length > 0)
    .join(" ")
    .replace(/-/g, " ");
  if (text.length === 0) {
    return { flagged: false, hits: [], reasons: [] };
  }

  const hits: CounterfeitScanHit[] = [];
  const seen = new Set<string>();
  for (const { brand, patterns } of COMPILED) {
    for (const { phrase, regex } of patterns) {
      if (regex.test(text) && !seen.has(brand.name)) {
        seen.add(brand.name);
        hits.push({ brand: brand.name, matched: phrase });
        break;
      }
    }
  }

  const reasons = hits.map(
    (h) =>
      `Mentions a protected brand "${h.matched}" — listings that reference brands the seller cannot license go through human review.`,
  );
  return { flagged: hits.length > 0, hits, reasons };
}

export const PROTECTED_BRANDS = BRANDS;
