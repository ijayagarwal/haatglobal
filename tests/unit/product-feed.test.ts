import { describe, expect, it } from "vitest";
import { buildGoogleMerchantXml, type ProductFeedItem } from "@/lib/seo/product-feed";

const item: ProductFeedItem = {
  id: "p1",
  title: "Hand-block printed table runner",
  description: "Made in Bagru, Rajasthan.",
  link: "https://haatglobal.com/products/runner",
  imageLink: "https://cdn.example.com/runner.jpg",
  priceMajor: 18,
  currency: "USD",
  brand: "Bagru Crafts",
  availability: "in_stock",
  productType: "Table linen",
};

describe("buildGoogleMerchantXml", () => {
  it("emits RSS with the Google g: namespace and a channel", () => {
    const xml = buildGoogleMerchantXml([item]);
    expect(xml).toContain('xmlns:g="http://base.google.com/ns/1.0"');
    expect(xml).toContain("<channel>");
  });

  it("carries the required Merchant attributes", () => {
    const xml = buildGoogleMerchantXml([item]);
    expect(xml).toContain("<g:id>p1</g:id>");
    expect(xml).toContain("<g:price>18.00 USD</g:price>");
    expect(xml).toContain("<g:link>https://haatglobal.com/products/runner</g:link>");
    expect(xml).toContain("<g:image_link>https://cdn.example.com/runner.jpg</g:image_link>");
    expect(xml).toContain("<g:availability>in_stock</g:availability>");
    expect(xml).toContain("<g:condition>new</g:condition>");
    expect(xml).toContain("<g:identifier_exists>no</g:identifier_exists>");
  });

  it("declares the real US shipping cost when provided — never a 0.00 teaser", () => {
    const xml = buildGoogleMerchantXml([{ ...item, shippingUsMajor: 11.87 }]);
    expect(xml).toContain("<g:country>US</g:country>");
    expect(xml).toContain("<g:price>11.87 USD</g:price>");
    expect(xml).not.toContain("0.00 USD");
  });

  it("omits g:shipping entirely when no shipping cost is known", () => {
    const xml = buildGoogleMerchantXml([item]);
    expect(xml).not.toContain("<g:shipping>");
    expect(xml).not.toContain("0.00 USD");
  });

  it("formats price to two decimals", () => {
    expect(buildGoogleMerchantXml([{ ...item, priceMajor: 9.5 }])).toContain(
      "<g:price>9.50 USD</g:price>",
    );
  });

  it("escapes XML and truncates an over-long title", () => {
    const longTitle = "A & B ".repeat(40); // 240 chars, contains &
    const xml = buildGoogleMerchantXml([{ ...item, title: longTitle }]);
    expect(xml).toContain("&amp;"); // & escaped
    expect(xml).toContain("…"); // truncated with an ellipsis
  });

  it("renders one <item> per product", () => {
    const xml = buildGoogleMerchantXml([item, { ...item, id: "p2" }]);
    expect((xml.match(/<item>/g) ?? []).length).toBe(2);
  });
});
