/**
 * Restricted-goods keyword scanner.
 *
 * Developer Build Spec §15.3. Runs on every publish (and any other path
 * that wants a quick deterministic check) as belt-and-suspenders on top
 * of the AI's own restrictedGoodsFlag — if a seller edits "shawl" into
 * "ivory shawl" after AI generation, this catch fires regardless.
 *
 * Pure function: title + description (concatenated, lowercased) match against
 * the keyword lists in data/restricted-goods.json. Word-boundary matching
 * avoids false positives ("antique" doesn't fire on "antiquated", and
 * "knife" doesn't fire inside "knives" — see the unit tests).
 *
 * Image-based detection (computer vision for ivory/wildlife/weapons) is
 * deferred to Phase 1.5 per user direction; this is the keyword pass.
 */

import data from "@/data/restricted-goods.json";

export type RestrictedCategory = {
  id: string;
  label: string;
  keywords: string[];
  reason: string;
};

export type RestrictedScanInput = {
  titleEn: string | null;
  descriptionEn: string | null;
};

export type RestrictedScanHit = {
  category: string;
  label: string;
  reason: string;
  matched: string;
};

export type RestrictedScanResult = {
  flagged: boolean;
  hits: RestrictedScanHit[];
  reasons: string[];
};

const CATEGORIES: RestrictedCategory[] = (data as { categories: RestrictedCategory[] }).categories;

// Pre-compile per-category regexes once. Word-boundary anchored so substrings
// don't false-fire. Multi-word phrases match as-is (case-insensitive).
const COMPILED: Array<{
  category: RestrictedCategory;
  patterns: Array<{ keyword: string; regex: RegExp }>;
}> = CATEGORIES.map((c) => ({
  category: c,
  patterns: c.keywords.map((k) => ({
    keyword: k,
    regex: new RegExp(`\\b${escapeRegex(k.toLowerCase())}\\b`, "i"),
  })),
}));

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function scanRestrictedGoods(input: RestrictedScanInput): RestrictedScanResult {
  // Normalise hyphens to spaces so multi-word keywords ("tortoise shell")
  // match hyphenated phrases ("tortoise-shell"). Word-boundary regex below
  // still gates on whole words.
  const text = [input.titleEn, input.descriptionEn]
    .filter((s): s is string => Boolean(s) && (s as string).trim().length > 0)
    .join(" ")
    .toLowerCase()
    .replace(/-/g, " ");
  if (text.length === 0) {
    return { flagged: false, hits: [], reasons: [] };
  }

  const hits: RestrictedScanHit[] = [];
  const seen = new Set<string>();
  for (const { category, patterns } of COMPILED) {
    for (const { keyword, regex } of patterns) {
      if (regex.test(text) && !seen.has(category.id)) {
        seen.add(category.id);
        hits.push({
          category: category.id,
          label: category.label,
          reason: category.reason,
          matched: keyword,
        });
        break; // one hit per category is enough
      }
    }
  }

  const reasons = hits.map((h) => `${h.label} (keyword "${h.matched}") — ${h.reason}`);
  return { flagged: hits.length > 0, hits, reasons };
}

export const RESTRICTED_CATEGORIES = CATEGORIES;
