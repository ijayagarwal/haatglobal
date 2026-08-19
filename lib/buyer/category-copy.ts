/**
 * Curated one-line taglines for the live categories.
 *
 * These override the DB descriptionEn, which is generic seed copy;
 * categoryTagline() falls back to the DB value for anything not mapped.
 *
 * The old "worlds" grouping (fabric / jewellery / other) lived here to drive
 * headed sections on /c. That page is now a single flat grid — a directory,
 * not a magazine contents page — so the grouping went with it.
 *
 * Pure + client-safe (no imports) so any surface can use it.
 */

export const CATEGORY_COPY: Record<string, { tagline: string }> = {
  "handwoven-textiles": {
    tagline:
      "Banarasi silks, Bhagalpur cottons, and handloom weaves — saris, dupattas, home textiles, and cloth by the metre.",
  },
  apparel: {
    tagline:
      "Hand-stitched, naturally dyed clothing — kurtas, saris, and everyday wear made by hand.",
  },
  jewellery: {
    tagline:
      "Loose gemstones and worked silver and gold — necklaces, earrings, and complete sets, stone and setting alike.",
  },
  "leather-bags": {
    tagline: "Hand-tooled leather bags and accessories, made to age well.",
  },
  "art-craft": {
    tagline:
      "Madhubani, Pattachitra, and miniature painting — work made by hand, signed by its maker.",
  },
};

export function categoryTagline(slug: string, dbDescription: string | null): string | null {
  return CATEGORY_COPY[slug]?.tagline ?? dbDescription ?? null;
}
