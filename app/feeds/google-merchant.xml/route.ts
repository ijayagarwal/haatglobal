import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers } from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { quoteMockRate } from "@/lib/integrations/logistics/mock";
import { buildGoogleMerchantXml, type ProductFeedItem } from "@/lib/seo/product-feed";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";

/**
 * /feeds/google-merchant.xml — Google Merchant Center product feed (US/USD).
 *
 * Submit this URL in Merchant Center as a scheduled-fetch feed. Each item's
 * price is the SAME USD list price the product page shows Google's US
 * crawler (currency localises by location; shipping/duties itemise at
 * checkout), so feed == page and Merchant Center's price check passes.
 * Products without a price or an image are skipped so the feed stays
 * approval-clean. Cached hourly.
 */
export const revalidate = 3600;

const MAX_ITEMS = 5000;

export async function GET() {
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      basePriceInr: products.basePriceInr,
      weightG: products.weightG,
      madeToOrder: products.madeToOrder,
      stockQty: products.stockQty,
      sellerBusinessName: sellers.businessName,
      categoryName: categories.nameEn,
      mediaUrl: productMedia.url,
      mediaPath: productMedia.storagePath,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoin(
      productMedia,
      and(eq(productMedia.productId, products.id), eq(productMedia.isPrimary, true)),
    )
    .where(and(eq(products.status, "published"), isNotNull(products.slug)))
    .limit(MAX_ITEMS);

  const items: ProductFeedItem[] = [];
  for (const r of rows) {
    if (!r.slug) continue;
    const imageLink = r.mediaUrl ?? (r.mediaPath ? productPhotoPublicUrl(r.mediaPath) : null);
    if (!imageLink) continue; // image_link is required

    // Same formula the product page + card use for a US visitor → feed
    // price matches the page (formatListPrice's conversion, unformatted).
    if (r.basePriceInr === null || r.basePriceInr <= 0) continue; // price is required

    const availability =
      !r.madeToOrder && r.stockQty !== null && r.stockQty <= 0 ? "out_of_stock" : "in_stock";

    // Real per-item US shipping from the same rate table checkout uses —
    // Merchant Center verifies advertised shipping against checkout, so a
    // 0.00 teaser would be a misrepresentation violation. No weight on
    // file → omit the attribute (account-level settings apply).
    let shippingUsMajor: number | undefined;
    if (r.weightG && r.weightG > 0) {
      const rate = quoteMockRate({
        fromCountry: "IN",
        toCountry: "US",
        weightG: r.weightG,
        declaredValueInrMinor: r.basePriceInr,
      });
      if (rate.ok) {
        shippingUsMajor =
          convertInrMinor(rate.rate.amountInrMinor, "USD", staticFxSnapshot()) / 100;
      }
    }

    items.push({
      id: r.id,
      title: r.titleEn,
      description: r.descriptionEn ?? r.titleEn,
      link: `${siteInfo.url}/products/${r.slug}`,
      imageLink,
      priceMajor: convertInrMinor(r.basePriceInr, "USD", staticFxSnapshot()) / 100,
      currency: "USD",
      brand: r.sellerBusinessName ?? siteInfo.brandName,
      availability,
      productType: r.categoryName ?? undefined,
      shippingUsMajor,
    });
  }

  return new Response(buildGoogleMerchantXml(items), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=1800",
    },
  });
}
