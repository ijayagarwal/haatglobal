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
  // Public profiles the brand owns — `sameAs` ties this Organization entity
  // to its social presence, which is what lets Google merge them into one
  // knowledge-panel identity. Nulls (unclaimed handles) are dropped.
  const sameAs = [siteInfo.social.instagram, siteInfo.social.linkedin].filter((u): u is string =>
    Boolean(u),
  );

  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "Organization",
    name: siteInfo.brandName,
    legalName: siteInfo.legalName,
    url: siteInfo.url,
    logo: `${siteInfo.url}/apple-icon`,
    description:
      "A premium global marketplace for products made in India. Every seller verified, every price all-inclusive, every story honest.",
    sameAs,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: siteInfo.email,
      telephone: siteInfo.phoneTel,
      areaServed: "Worldwide",
      availableLanguage: ["English"],
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: siteInfo.address.line1,
      addressLocality: siteInfo.address.city,
      addressRegion: siteInfo.address.state,
      addressCountry: "IN",
    },
  };
}

// ---------------------------------------------------------------------------
// WebSite (+ sitelinks SearchAction)
// ---------------------------------------------------------------------------

/**
 * Site-wide WebSite payload. The SearchAction tells Google the URL shape of
 * our search so it can render a sitelinks search box directly under the
 * brand in results (target → /search?q={search_term_string}). Rendered
 * once in the storefront layout alongside the Organization payload.
 */
export function websiteJsonLd(): JsonLd {
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "WebSite",
    name: siteInfo.brandName,
    url: siteInfo.url,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteInfo.url}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

// ---------------------------------------------------------------------------
// ItemList (category / collection listing pages)
// ---------------------------------------------------------------------------

export type ItemListEntry = {
  /** Display name of the item (product title). */
  name: string;
  /** Absolute URL of the item's canonical page. */
  url: string;
};

/**
 * An ordered list of products on a listing page (category, collection).
 * Helps search engines read the page as a product list and can power a
 * carousel rich result. Returns null for an empty list so the caller can
 * skip rendering.
 */
export function itemListJsonLd(items: ItemListEntry[]): JsonLd | null {
  if (items.length === 0) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "ItemList",
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}

// ---------------------------------------------------------------------------
// Article (guides / editorial)
// ---------------------------------------------------------------------------

export type ArticleJsonLdInput = {
  headline: string;
  description: string;
  /** Absolute URL of the article. */
  url: string;
  /** ISO dates. */
  datePublished?: string;
  dateModified?: string;
};

/**
 * Article payload for long-form guide pages. Author + publisher are the
 * haat Organization (we don't expose individual bylines yet). Powers the
 * article rich result + feeds the brand's topical authority.
 */
export function articleJsonLd(input: ArticleJsonLdInput): JsonLd {
  const article: JsonLd = {
    "@context": SCHEMA_CONTEXT,
    "@type": "Article",
    headline: input.headline,
    description: input.description,
    url: input.url,
    mainEntityOfPage: input.url,
    author: { "@type": "Organization", name: siteInfo.brandName, url: siteInfo.url },
    publisher: {
      "@type": "Organization",
      name: siteInfo.brandName,
      logo: { "@type": "ImageObject", url: `${siteInfo.url}/apple-icon` },
    },
  };
  if (input.datePublished) article.datePublished = input.datePublished;
  if (input.dateModified) article.dateModified = input.dateModified;
  return article;
}

// ---------------------------------------------------------------------------
// FAQPage
// ---------------------------------------------------------------------------

export type FaqEntry = { question: string; answer: string };

/**
 * FAQPage payload — eligible for the expandable Q&A rich result. Answers
 * must be plain text (strip any inline-link markup before calling). Returns
 * null for an empty list.
 */
export function faqJsonLd(items: FaqEntry[]): JsonLd | null {
  if (items.length === 0) return null;
  return {
    "@context": SCHEMA_CONTEXT,
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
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
