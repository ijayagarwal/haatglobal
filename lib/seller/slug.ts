/**
 * Pure slug-shaping helpers. No DB, no server-only — safe to import from
 * tests, Edge runtime, or client modules that need a deterministic preview.
 *
 * Collision-probing lives in lib/seller/story.ts because it needs the DB;
 * this file owns only what's pure.
 */

const SLUG_MAX = 60;
const SLUG_FALLBACK = "artisan";

export function makeSlugCandidate(input: string | null | undefined): string {
  const base = (input ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, "");
  return base.length >= 2 ? base : SLUG_FALLBACK;
}

export const SLUG_MAX_LEN = SLUG_MAX;
export const SLUG_DEFAULT_FALLBACK = SLUG_FALLBACK;
