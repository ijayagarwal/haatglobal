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
  profilePageJsonLd,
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
    // OnlineStore, not Organization/LocalBusiness — it is a subtype of
    // Organization that says "sells online" without asserting a shopfront.
    expect(out["@type"]).toBe("OnlineStore");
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

describe("organizationJsonLd — entity disambiguation", () => {
  // "haat" is a common Hindi/Bengali noun for a village market. Without these
  // fields a retrieval engine cannot tell the brand from the noun, which is
  // the difference between being cited and being ignored.
  it("distinguishes the brand from the common noun", () => {
    const out = organizationJsonLd();
    expect(out.alternateName).toBeTruthy();
    const disambiguation = String(out.disambiguatingDescription ?? "");
    expect(disambiguation.length).toBeGreaterThan(40);
    expect(disambiguation).toMatch(/export/i);
  });

  it("claims only the delivery area the platform actually enforces", () => {
    const out = organizationJsonLd();
    const area = out.areaServed as Record<string, unknown>;
    // No code path blocks an Indian delivery address, so schema must not
    // assert one. The export framing is prose, not a delivery exclusion.
    expect(String(area.name)).toBe("Worldwide");
  });

  it("carries a stable @id other payloads can reference", () => {
    expect(String(organizationJsonLd()["@id"])).toMatch(/#organization$/);
  });

  it("names the founder and founding date", () => {
    const out = organizationJsonLd();
    const founder = out.founder as Record<string, unknown>;
    expect(founder["@type"]).toBe("Person");
    expect(founder.name).toBeTruthy();
    expect(String(out.foundingDate)).toMatch(/^\d{4}(-\d{2})?/);
  });

  it("declares topical authority via knowsAbout", () => {
    const topics = organizationJsonLd().knowsAbout as string[];
    expect(Array.isArray(topics)).toBe(true);
    expect(topics.length).toBeGreaterThan(2);
  });
});

describe("profilePageJsonLd", () => {
  const full = {
    name: "Ramesh Chhipa",
    url: "https://haatglobal.com/sellers/ramesh-chhipa",
    description: "Third-generation block printer working in natural dyes.",
    image: "https://cdn.example.com/workshop.jpg",
    craft: "Block printing",
    city: "Bagru",
    state: "Rajasthan",
    dateModified: "2026-07-01T00:00:00.000Z",
  };

  it("wraps a Person, never a LocalBusiness", () => {
    const out = profilePageJsonLd(full);
    expect(out["@type"]).toBe("ProfilePage");
    const person = out.mainEntity as Record<string, unknown>;
    // A workshop is not a shop the public can visit. Asserting LocalBusiness
    // here would be a false claim about a physical retail address.
    expect(person["@type"]).toBe("Person");
    expect(person.name).toBe("Ramesh Chhipa");
  });

  it("maps craft to an Occupation and location to an Indian address", () => {
    const person = profilePageJsonLd(full).mainEntity as Record<string, unknown>;
    const occupation = person.hasOccupation as Record<string, unknown>;
    expect(occupation["@type"]).toBe("Occupation");
    expect(occupation.name).toBe("Block printing");
    const place = person.homeLocation as Record<string, unknown>;
    const address = place.address as Record<string, unknown>;
    expect(address.addressLocality).toBe("Bagru");
    expect(address.addressCountry).toBe("IN");
  });

  it("omits every field the seller never filled in", () => {
    // Padding absent seller data with plausible defaults is fabricated
    // structured data — the fastest way to get all of it discounted.
    const out = profilePageJsonLd({ name: "Anon", url: "https://haatglobal.com/sellers/anon" });
    const person = out.mainEntity as Record<string, unknown>;
    expect(person).not.toHaveProperty("description");
    expect(person).not.toHaveProperty("image");
    expect(person).not.toHaveProperty("hasOccupation");
    expect(person).not.toHaveProperty("homeLocation");
    expect(out).not.toHaveProperty("dateModified");
  });

  it("builds a location block from a state alone", () => {
    const person = profilePageJsonLd({ ...full, city: null }).mainEntity as Record<string, unknown>;
    const place = person.homeLocation as Record<string, unknown>;
    const address = place.address as Record<string, unknown>;
    expect(address).not.toHaveProperty("addressLocality");
    expect(address.addressRegion).toBe("Rajasthan");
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
