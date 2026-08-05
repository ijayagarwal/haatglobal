/**
 * Destination landing-page copy — the "buy from India, delivered to X" set.
 *
 * These pages exist because the highest-intent query an export marketplace
 * can rank for isn't "handicrafts" (a browse query owned by Etsy and
 * Amazon) — it's the shipping-qualified long tail: "buy Indian handicrafts
 * in the USA", "Indian handloom delivered to Australia", "GI silk saree
 * shipping to UK". Those searchers have already decided WHAT they want and
 * are asking whether they can actually get it, which is exactly the
 * question this marketplace answers better than a generic marketplace does.
 *
 * Pure config so the route, the sitemap and any future nav read one source.
 * Slugs are the country name, not the ISO code: /shipping-to/united-states
 * carries the keyword, /shipping-to/us does not.
 */

import type { SupportedDestination } from "@/lib/preferences/country";

export type DestinationGuide = {
  code: Exclude<SupportedDestination, "IN">;
  slug: string;
  country: string;
  /** "the United States" — reads correctly mid-sentence. */
  theCountry: string;
  demonym: string;
  currency: string;
  /** Indicative door-to-door window, in days, for the copy + FAQ. */
  deliveryDays: [number, number];
  /** One honest line about that market's duty treatment. */
  dutyNote: string;
  /** Categories this corridor actually buys — drives the on-page links. */
  popularCategories: string[];
};

/**
 * India ships FROM, so it isn't a destination guide — a page telling an
 * Indian buyer about importing from India would be nonsense.
 */
export const DESTINATION_GUIDES: DestinationGuide[] = [
  {
    code: "US",
    slug: "united-states",
    country: "United States",
    theCountry: "the United States",
    demonym: "American",
    currency: "USD",
    deliveryDays: [6, 12],
    dutyNote:
      "Most orders under the US de minimis threshold clear without duty. Anything above it is quoted before you pay, never sprung at the door.",
    popularCategories: ["handwoven-textiles", "jewellery", "heritage-home", "spice-flavour"],
  },
  {
    code: "GB",
    slug: "united-kingdom",
    country: "United Kingdom",
    theCountry: "the United Kingdom",
    demonym: "British",
    currency: "GBP",
    deliveryDays: [6, 12],
    dutyNote:
      "UK VAT and any duty are calculated at checkout and paid up front, so your parcel is never held for a courier handling fee.",
    popularCategories: ["handwoven-textiles", "apparel", "jewellery", "tea-coffee"],
  },
  {
    code: "AE",
    slug: "uae",
    country: "United Arab Emirates",
    theCountry: "the UAE",
    demonym: "Emirati",
    currency: "AED",
    deliveryDays: [4, 8],
    dutyNote:
      "The Gulf corridor is the shortest from India — most parcels land inside a week, with duty quoted before payment.",
    popularCategories: ["jewellery", "handwoven-textiles", "heritage-home", "wellness"],
  },
  {
    code: "CA",
    slug: "canada",
    country: "Canada",
    theCountry: "Canada",
    demonym: "Canadian",
    currency: "CAD",
    deliveryDays: [7, 14],
    dutyNote:
      "Canadian duty and GST/HST are quoted at checkout, so nothing is collected at your door on delivery.",
    popularCategories: ["handwoven-textiles", "jewellery", "art-craft", "tea-coffee"],
  },
  {
    code: "AU",
    slug: "australia",
    country: "Australia",
    theCountry: "Australia",
    demonym: "Australian",
    currency: "AUD",
    deliveryDays: [7, 14],
    dutyNote:
      "GST on imported goods is included in the price you're quoted. Australia's biosecurity rules mean some botanicals can't ship — those listings won't offer Australia at checkout.",
    popularCategories: ["handwoven-textiles", "jewellery", "heritage-home", "leather-bags"],
  },
  {
    code: "SG",
    slug: "singapore",
    country: "Singapore",
    theCountry: "Singapore",
    demonym: "Singaporean",
    currency: "SGD",
    deliveryDays: [4, 9],
    dutyNote:
      "Singapore GST is calculated up front. The corridor is fast and rarely sees customs delay.",
    popularCategories: ["jewellery", "handwoven-textiles", "tea-coffee", "wellness"],
  },
  {
    code: "DE",
    slug: "germany",
    country: "Germany",
    theCountry: "Germany",
    demonym: "German",
    currency: "EUR",
    deliveryDays: [6, 12],
    dutyNote:
      "EU import VAT and duty are quoted at checkout and paid with the order, so DHL won't hold your parcel for payment.",
    popularCategories: ["handwoven-textiles", "heritage-home", "wellness", "paper-stationery"],
  },
  {
    code: "FR",
    slug: "france",
    country: "France",
    theCountry: "France",
    demonym: "French",
    currency: "EUR",
    deliveryDays: [6, 12],
    dutyNote:
      "EU import VAT and duty are settled at checkout, not on delivery — the price you agree is the price you pay.",
    popularCategories: ["handwoven-textiles", "jewellery", "art-craft", "heritage-home"],
  },
];

export function destinationBySlug(slug: string): DestinationGuide | null {
  return DESTINATION_GUIDES.find((d) => d.slug === slug) ?? null;
}
