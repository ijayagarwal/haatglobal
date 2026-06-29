/**
 * Craft regions — landing pages at /crafts/[region] that group products by
 * the maker's home state ("handicrafts from Rajasthan", etc.).
 *
 * Pure helpers (no DB): slugify a state name, and an editorial intro for the
 * known craft states with a graceful fallback. The DB-backed region list +
 * product query live in lib/crafts/query.ts.
 *
 * Thin-content guard: a region page with fewer than MIN_REGION_PRODUCTS
 * published products renders but noindexes itself (and is left out of the
 * sitemap), so we never ask Google to rank an empty doorway. As the catalogue
 * grows, pages cross the threshold and start asking to rank on their own.
 */

export const MIN_REGION_PRODUCTS = 3;

/** State name → URL slug. "Jammu & Kashmir" → "jammu-and-kashmir". */
export function slugifyRegion(state: string): string {
  return state
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export type RegionIntro = { heading: string; blurb: string };

// Editorial intros for the major craft states. Keyed by slug. Anything not
// listed gets the generic fallback below — still useful, never empty.
const REGION_INTROS: Record<string, RegionIntro> = {
  rajasthan: {
    heading: "Handicrafts from Rajasthan",
    blurb:
      "Block-printed textiles from Bagru and Sanganer, Jaipur's blue pottery, hand-carved furniture, and mirror-work embroidery — Rajasthan's craft is colour and pattern, made by hand.",
  },
  "uttar-pradesh": {
    heading: "Handicrafts from Uttar Pradesh",
    blurb:
      "Banarasi silk woven in Varanasi, Moradabad brassware, and Lucknow's delicate chikankari embroidery — some of India's most storied crafts come from here.",
  },
  "jammu-and-kashmir": {
    heading: "Handicrafts from Kashmir",
    blurb:
      "Genuine Pashmina, hand-knotted carpets, walnut-wood carving, and papier-mâché — Kashmiri craft is fineness and patience, made high in the mountains.",
  },
  kashmir: {
    heading: "Handicrafts from Kashmir",
    blurb:
      "Genuine Pashmina, hand-knotted carpets, walnut-wood carving, and papier-mâché — Kashmiri craft is fineness and patience, made high in the mountains.",
  },
  "tamil-nadu": {
    heading: "Handicrafts from Tamil Nadu",
    blurb:
      "Kanjivaram silk, Thanjavur bronze and painting, and temple-town metalwork — Tamil Nadu's crafts carry centuries of devotion and skill.",
  },
  gujarat: {
    heading: "Handicrafts from Gujarat",
    blurb:
      "Bandhani tie-dye, intricate Patola double-ikat, and mirror-work embroidery — Gujarat's textiles are some of the most labour-intensive in the world.",
  },
  "west-bengal": {
    heading: "Handicrafts from West Bengal",
    blurb:
      "Kantha embroidery, terracotta, and Dhokra metal casting — Bengal's craft runs from fine stitch-work to ancient lost-wax bronze.",
  },
  karnataka: {
    heading: "Handicrafts from Karnataka",
    blurb:
      "Mysore silk and sandalwood, and the lacquered Channapatna wooden toys — Karnataka's crafts are smooth, bright, and made to be handled.",
  },
  kerala: {
    heading: "Handicrafts from Kerala",
    blurb:
      "Coir, Aranmula metal mirrors, and screw-pine weaving — Kerala's crafts are rooted in its backwaters and groves.",
  },
  maharashtra: {
    heading: "Handicrafts from Maharashtra",
    blurb:
      "Paithani silk, Warli folk painting, and Kolhapuri leather — Maharashtra's crafts span the courtly and the tribal.",
  },
  odisha: {
    heading: "Handicrafts from Odisha",
    blurb:
      "Sambalpuri ikat, Pattachitra scroll painting, and silver filigree — Odisha's craft is detail at the smallest scale.",
  },
  "madhya-pradesh": {
    heading: "Handicrafts from Madhya Pradesh",
    blurb:
      "Sheer Chanderi and Maheshwari weaves, and Gond folk painting — the crafts of India's heart, light and luminous.",
  },
  bihar: {
    heading: "Handicrafts from Bihar",
    blurb:
      "Madhubani (Mithila) painting and sikki grass-work — Bihar's craft is bold line and natural colour.",
  },
};

export function regionIntro(slug: string, stateName: string): RegionIntro {
  return (
    REGION_INTROS[slug] ?? {
      heading: `Handicrafts from ${stateName}`,
      blurb: `Handmade pieces from verified makers in ${stateName}, India — each with an all-inclusive price to your door.`,
    }
  );
}
