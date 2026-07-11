/**
 * Curated category copy + world grouping for the storefront.
 *
 * haat sells deliberately narrow: two worlds we know well — fabric &
 * textiles, and jewellery & gems — plus a little else. This map is the
 * source of truth for how each live category is described and which world
 * it belongs to, so the /c page can showcase the two specialities clearly.
 * Taglines override the DB descriptionEn (which is generic seed copy);
 * categoryTagline() falls back to the DB value for anything not mapped.
 *
 * Pure + client-safe (no imports) so any surface can use it.
 */

export type CategoryWorld = "fabric" | "jewellery" | "other";

export const CATEGORY_COPY: Record<string, { world: CategoryWorld; tagline: string }> = {
  "handwoven-textiles": {
    world: "fabric",
    tagline:
      "Banarasi silks, Bhagalpur cottons, and handloom weaves — saris, dupattas, home textiles, and cloth by the metre.",
  },
  apparel: {
    world: "fabric",
    tagline:
      "Hand-stitched, naturally dyed clothing — kurtas, saris, and everyday wear made by hand.",
  },
  jewellery: {
    world: "jewellery",
    tagline:
      "Loose gemstones and worked silver and gold — necklaces, earrings, and complete sets, stone and setting alike.",
  },
  "leather-bags": {
    world: "other",
    tagline: "Hand-tooled leather bags and accessories, made to age well.",
  },
};

/** The two headline worlds, in display order, with their section blurbs. */
export const CATEGORY_WORLDS: Array<{ key: CategoryWorld; title: string; blurb: string }> = [
  {
    key: "fabric",
    title: "Fabric & textiles",
    blurb:
      "Saris, garments, home textiles, and cloth by the metre — handwoven and hand-finished across India.",
  },
  {
    key: "jewellery",
    title: "Jewellery & gems",
    blurb: "Loose gemstones, and silver and gold worked into necklaces, earrings, and sets.",
  },
];

export function categoryWorld(slug: string): CategoryWorld {
  return CATEGORY_COPY[slug]?.world ?? "other";
}

export function categoryTagline(slug: string, dbDescription: string | null): string | null {
  return CATEGORY_COPY[slug]?.tagline ?? dbDescription ?? null;
}
