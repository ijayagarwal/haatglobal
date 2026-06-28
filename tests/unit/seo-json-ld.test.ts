/**
 * Schema.org JSON-LD payloads — Plan P6.C050.
 *
 * Pin the shape Google Rich Results Test expects. A drift here
 * breaks the product-rich-snippet, so the field names + nesting
 * + URL formats are pinned explicitly.
 */

import { describe, expect, it } from "vitest";
import {
  breadcrumbJsonLd,
  itemListJsonLd,
  organizationJsonLd,
  productJsonLd,
  websiteJsonLd,
} from "@/lib/seo/json-ld";

describe("productJsonLd", () => {
  const base = {
    name: "Banarasi silk shawl",
    description: "Hand-woven Banarasi silk. Made by Priya.",
    url: "https://www.example.com/products/banarasi-shawl",
    images: ["https://cdn.example.com/banarasi-1.avif"],
    currency: "USD",
    price: 240,
    inStock: true,
  };

  it("has the right @context and @type", () => {
    const out = productJsonLd(base);
    expect(out["@context"]).toBe("https://schema.org");
    expect(out["@type"]).toBe("Product");
  });

  it("embeds the offer with InStock availability", () => {
    const out = productJsonLd(base);
    expect(out.offers).toEqual({
      "@type": "Offer",
      url: base.url,
      priceCurrency: "USD",
      price: "240.00",
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
    });
  });

  it("flips availability to OutOfStock", () => {
    const out = productJsonLd({ ...base, inStock: false });
    const offer = out.offers as Record<string, unknown>;
    expect(offer.availability).toBe("https://schema.org/OutOfStock");
  });

  it("includes brand when provided", () => {
    const out = productJsonLd({ ...base, brandName: "Priya's Atelier" });
    expect(out.brand).toEqual({ "@type": "Brand", name: "Priya's Atelier" });
  });

  it("omits brand when null", () => {
    const out = productJsonLd({ ...base, brandName: null });
    expect(out.brand).toBeUndefined();
  });

  it("includes aggregateRating only when reviewCount > 0", () => {
    const withReviews = productJsonLd({
      ...base,
      rating: { ratingValue: 4.7, reviewCount: 23 },
    });
    expect(withReviews.aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: "4.7",
      reviewCount: 23,
      bestRating: "5",
      worstRating: "1",
    });

    const zeroReviews = productJsonLd({
      ...base,
      rating: { ratingValue: 0, reviewCount: 0 },
    });
    expect(zeroReviews.aggregateRating).toBeUndefined();
  });

  it("includes sku when supplied (cross-platform linking)", () => {
    const out = productJsonLd({ ...base, sku: "haat-prod-abc123" });
    expect(out.sku).toBe("haat-prod-abc123");
  });

  it("price always carries two decimal digits", () => {
    const integral = productJsonLd({ ...base, price: 100 });
    const offer = integral.offers as Record<string, unknown>;
    expect(offer.price).toBe("100.00");

    const frac = productJsonLd({ ...base, price: 9.5 });
    const offer2 = frac.offers as Record<string, unknown>;
    expect(offer2.price).toBe("9.50");
  });

  it("preserves all image URLs in order (hero first)", () => {
    const images = [
      "https://cdn.example.com/hero.avif",
      "https://cdn.example.com/detail-1.avif",
      "https://cdn.example.com/detail-2.avif",
    ];
    const out = productJsonLd({ ...base, images });
    expect(out.image).toEqual(images);
  });
});

describe("organizationJsonLd", () => {
  it("publishes the brand identity", () => {
    const out = organizationJsonLd();
    expect(out["@type"]).toBe("Organization");
    expect(out.name).toBe("haat");
    expect(out.legalName).toBeTruthy();
    expect(out.url).toMatch(/^https?:\/\//);
    expect(out.logo).toMatch(/apple-icon$/);
  });

  it("links social profiles via sameAs (entity reconciliation)", () => {
    const out = organizationJsonLd();
    const sameAs = out.sameAs as string[];
    expect(Array.isArray(sameAs)).toBe(true);
    expect(sameAs.every((u) => /^https?:\/\//.test(u))).toBe(true);
    expect(sameAs.some((u) => /instagram\.com/.test(u))).toBe(true);
    expect(sameAs.some((u) => /linkedin\.com/.test(u))).toBe(true);
  });

  it("carries a contactPoint and postal address", () => {
    const out = organizationJsonLd();
    const contact = out.contactPoint as Record<string, unknown>;
    expect(contact["@type"]).toBe("ContactPoint");
    expect(contact.email).toBeTruthy();
    const address = out.address as Record<string, unknown>;
    expect(address["@type"]).toBe("PostalAddress");
    expect(address.addressCountry).toBe("IN");
  });
});

describe("websiteJsonLd", () => {
  it("declares a SearchAction pointing at /search?q=", () => {
    const out = websiteJsonLd();
    expect(out["@type"]).toBe("WebSite");
    const action = out.potentialAction as Record<string, unknown>;
    expect(action["@type"]).toBe("SearchAction");
    const target = action.target as Record<string, unknown>;
    expect(target.urlTemplate).toMatch(/\/search\?q=\{search_term_string\}$/);
    expect(action["query-input"]).toBe("required name=search_term_string");
  });
});

describe("itemListJsonLd", () => {
  it("returns null for an empty list", () => {
    expect(itemListJsonLd([])).toBeNull();
  });

  it("emits 1-indexed ListItem entries with name + url", () => {
    const out = itemListJsonLd([
      { name: "Banarasi shawl", url: "https://example.com/products/banarasi-shawl" },
      { name: "Blue pottery bowl", url: "https://example.com/products/blue-pottery-bowl" },
    ]);
    expect(out).not.toBeNull();
    const list = out as Record<string, unknown>;
    expect(list["@type"]).toBe("ItemList");
    expect(list.numberOfItems).toBe(2);
    const items = list.itemListElement as Array<Record<string, unknown>>;
    expect(items[0].position).toBe(1);
    expect(items[1].position).toBe(2);
    expect(items[1].name).toBe("Blue pottery bowl");
    expect(items[0].url).toMatch(/banarasi-shawl$/);
  });
});

describe("breadcrumbJsonLd", () => {
  it("returns null for empty input", () => {
    expect(breadcrumbJsonLd([])).toBeNull();
  });

  it("emits 1-indexed itemListElement entries", () => {
    const out = breadcrumbJsonLd([
      { name: "Home", url: "https://example.com/" },
      { name: "Handwoven Textiles", url: "https://example.com/c/handwoven-textiles" },
      { name: "Banarasi shawl", url: "https://example.com/products/banarasi-shawl" },
    ]);
    expect(out).not.toBeNull();
    const list = out as Record<string, unknown>;
    expect(list["@type"]).toBe("BreadcrumbList");
    const items = list.itemListElement as Array<Record<string, unknown>>;
    expect(items).toHaveLength(3);
    expect(items[0].position).toBe(1);
    expect(items[2].position).toBe(3);
    expect(items[2].name).toBe("Banarasi shawl");
  });
});
