/**
 * Committed category hero images — public/categories/{slug}.{ext}.
 *
 * Used as the heroImage fallback so the /c grid + homepage portals show real
 * photography without a DB write. A category's DB `heroImage` (if an admin
 * sets one via scripts/set-category-images.ts) still takes precedence; if
 * neither exists, the card falls back to its tinted monogram.
 *
 * Extensions are explicit because the source files are a mix of jpeg/webp/jpg
 * (local public assets render through next/image with no remote config).
 */

const CATEGORY_HERO: Record<string, string> = {
  apparel: "/categories/apparel.jpeg",
  "art-craft": "/categories/art-craft.jpeg",
  "handwoven-textiles": "/categories/handwoven-textiles.webp",
  "heritage-home": "/categories/heritage-home.webp",
  jewellery: "/categories/jewellery.jpeg",
  "leather-bags": "/categories/leather-bags.jpeg",
  "metal-ware": "/categories/metal-ware.jpg",
  "paper-stationery": "/categories/paper-stationery.jpeg",
  "spice-flavour": "/categories/spice-flavour.jpeg",
  "tea-coffee": "/categories/tea-coffee.jpeg",
  wellness: "/categories/wellness.jpeg",
  "wood-stone": "/categories/wood-stone.jpg",
};

/** Resolve a category's hero: DB value wins, then the committed file. */
export function categoryHero(slug: string, dbHeroImage?: string | null): string | null {
  return dbHeroImage ?? CATEGORY_HERO[slug] ?? null;
}
