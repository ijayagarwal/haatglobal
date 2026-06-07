/**
 * Schema.org JSON-LD helpers — Plan P6.C048.
 *
 * Pure functions that build the structured-data payloads Google,
 * Bing, and OpenGraph parsers index. We never inline literal JSON-
 * LD inside JSX — every payload routes through here so the schema
 * shape is one place to fix when search consoles flag a warning.
 *
 * Google Rich Results Test expectations as of P6.C048:
 *
 *   • Product → name, image, description, offers.priceCurrency +
 *     offers.price + offers.availability + offers.url. Optional:
 *     brand, aggregateRating, sku.
 *   • Organization → name, url, logo, contactPoint, sameAs.
 *   • BreadcrumbList → itemListElement[] with position + name +
 *     item (URL).
 *
 * The returned objects are typed loosely as `Record<string,
 * unknown>` so the caller can JSON.stringify into a script tag
 * without TypeScript getting in the way of free-form `@type`
 * fields.
 */

import { siteInfo } from "@/lib/site-info";

const SCHEMA_CONTEXT = "https://schema.org";

export type JsonLd = Record<string, unknown>;

// ---------------------------------------------------------------------------
// Product
// ---------------------------------------------------------------------------

export type ProductJsonLdInput = {
  name: string;
  description: string;
  /** Absolute URL of the canonical product page. */
  url: string;
  /** Absolute URLs of product photos (hero first). */
  images: string[];
  /** Currency code (USD, INR, EUR, …). */
  currency: string;
  /** Price in MAJOR units (rupees, dollars). */
  price: number;
  /** Whether the product is currently in stock. */
  inStock: boolean;
  /** Optional brand / seller name surfaced to crawlers. */
  brandName?: string | null;
  /** Optional aggregate rating (0-5). Skip if no reviews yet. */
  rating?: { ratingValue: number; reviewCount: number } | null;
  /** Optional SKU / haat product id for cross-platform linking. */
  sku?: string | null;
};

export function productJsonLd(input: ProductJsonLdInput): JsonLd {
  const offer: JsonLd = {
    "@type": "Offer",
    url: input.url,
    priceCurrency: input.currency,
    price: input.price.toFixed(2),
    availability: input.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    itemCondition: "https://schema.org/NewCondition",
  };

  const product: JsonLd = {
    "@context": SCHEMA_CONTEXT,
    "@type": "Product",
    name: input.name,
    description: input.description,
    image: input.images,
    url: input.url,
    offers: offer,
  };

  if (input.brandName) {
    product.brand = { "@type": "Brand", name: input.brandName };
  }
  if (input.sku) {
    product.sku = input.sku;
  }
  if (input.rating && input.rating.reviewCount > 0) {
    product.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: input.rating.ratingValue.toFixed(1),
      reviewCount: input.rating.reviewCount,
      bestRating: "5",
      worstRating: "1",
    };
  }

  return product;
}

// ---------------------------------------------------------------------------
// Organization
// ---------------------------------------------------------------------------

/**
 * Site-wide Organization payload. Lives in the root layout so
 * every page advertises the same identity. Logo points at the
 * apple-icon route (180×180 brand mark) until the final raster
 * icon set lands (P6.C083).
 */
export function organizationJsonLd(): JsonLd {
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "Organization",
    name: siteInfo.brandName,
    legalName: siteInfo.legalName,
    url: siteInfo.url,
    logo: `${siteInfo.url}/apple-icon`,
    description:
      "A premium global marketplace for products made in India. Every seller verified, every price all-inclusive, every story honest.",
    sameAs: [] as string[],
  };
}

// ---------------------------------------------------------------------------
// BreadcrumbList
// ---------------------------------------------------------------------------

export type BreadcrumbItem = {
  /** Display name (e.g. "Handwoven Textiles"). */
  name: string;
  /** Absolute URL for this crumb. The last item's URL is the current page. */
  url: string;
};

/**
 * Crumbs render as the small "Home / Category / Product" trail on
 * the product page. The JSON-LD mirrors the visible trail so
 * Google can show the breadcrumb directly in search results.
 *
 * Items are 1-indexed in Schema.org. Empty arrays return null so
 * the caller can skip rendering when there's no trail.
 */
export function breadcrumbJsonLd(items: BreadcrumbItem[]): JsonLd | null {
  if (items.length === 0) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}
