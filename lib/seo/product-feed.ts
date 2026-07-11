/**
 * Google Merchant Center product feed (RSS 2.0 + the g: namespace).
 *
 * Pure string builder so it's testable without the DB. The route
 * (app/feeds/google-merchant.xml) loads published products, uses the SAME
 * list-price formula the product page shows (so feed price == page price —
 * the thing Merchant Center checks), and hands the items here to format.
 *
 * Target market: US / USD. Google crawls from the US, so the product page
 * it renders is the USD list price (currency localises by location) —
 * which is exactly what each item carries. Shipping is itemised at
 * checkout, so each item declares its real US shipping cost via
 * g:shipping (never 0 — a free-shipping claim checkout contradicts is a
 * misrepresentation violation). Handmade pieces have no GTIN/MPN, so
 * identifier_exists = no.
 */

import { siteInfo } from "@/lib/site-info";

export type ProductFeedItem = {
  /** Stable unique id (the product id). */
  id: string;
  title: string;
  description: string;
  /** Absolute canonical product URL. */
  link: string;
  /** Absolute https image URL. */
  imageLink: string;
  /** Price in MAJOR units (e.g. dollars). */
  priceMajor: number;
  /** ISO currency (USD). */
  currency: string;
  brand: string;
  availability: "in_stock" | "out_of_stock" | "preorder";
  /** Free-text category path (our category name). */
  productType?: string;
  /**
   * US shipping cost in MAJOR units. Omitted when the product has no
   * weight on file — those items rely on account-level shipping settings.
   */
  shippingUsMajor?: number;
  /** Official Google taxonomy path (from lib/categories/subcategories.ts). */
  googleProductCategory?: string;
  /** Groups size-variant offers of one product (Google apparel requirement). */
  itemGroupId?: string;
  /** Variant size for apparel offers (e.g. "M"). */
  size?: string;
  /** Apparel demographic attributes. */
  gender?: "male" | "female" | "unisex";
  ageGroup?: "adult" | "kids";
};

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      default:
        return "&quot;";
    }
  });
}

function truncate(value: string, max: number): string {
  const v = value.trim();
  return v.length <= max ? v : `${v.slice(0, max - 1).trimEnd()}…`;
}

function itemXml(item: ProductFeedItem): string {
  const price = `${item.priceMajor.toFixed(2)} ${item.currency}`;
  const productType = item.productType
    ? `\n      <g:product_type>${escapeXml(truncate(item.productType, 750))}</g:product_type>`
    : "";
  const shipping =
    item.shippingUsMajor !== undefined
      ? `\n      <g:shipping>
        <g:country>US</g:country>
        <g:price>${item.shippingUsMajor.toFixed(2)} ${item.currency}</g:price>
      </g:shipping>`
      : "";
  const opt = (tag: string, value: string | undefined) =>
    value ? `\n      <g:${tag}>${escapeXml(value)}</g:${tag}>` : "";
  return `    <item>
      <g:id>${escapeXml(item.id)}</g:id>
      <g:title>${escapeXml(truncate(item.title, 150))}</g:title>
      <g:description>${escapeXml(truncate(item.description, 5000))}</g:description>
      <g:link>${escapeXml(item.link)}</g:link>
      <g:image_link>${escapeXml(item.imageLink)}</g:image_link>
      <g:availability>${item.availability}</g:availability>
      <g:price>${price}</g:price>
      <g:condition>new</g:condition>
      <g:brand>${escapeXml(truncate(item.brand, 70))}</g:brand>
      <g:identifier_exists>no</g:identifier_exists>${shipping}${productType}${opt(
        "google_product_category",
        item.googleProductCategory,
      )}${opt("item_group_id", item.itemGroupId)}${opt("size", item.size)}${opt(
        "gender",
        item.gender,
      )}${opt("age_group", item.ageGroup)}
    </item>`;
}

export function buildGoogleMerchantXml(items: ProductFeedItem[]): string {
  const body = items.map(itemXml).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escapeXml(siteInfo.brandName)} — products</title>
    <link>${siteInfo.url}</link>
    <description>Made-in-India products from verified sellers — clear prices, shipped to your door.</description>
${body}
  </channel>
</rss>
`;
}
