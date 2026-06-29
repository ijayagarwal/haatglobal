import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers } from "@/lib/db/schema";
import { calculateLandedCost } from "@/lib/pricing/landed-cost";
import { buildGoogleMerchantXml, type ProductFeedItem } from "@/lib/seo/product-feed";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";

/**
 * /feeds/google-merchant.xml — Google Merchant Center product feed (US/USD).
 *
 * Submit this URL in Merchant Center as a scheduled-fetch feed. Each item's
 * price is the SAME US landed cost the product page shows Google's US
 * crawler (currency localises by location), so feed == page == checkout and
 * Merchant Center's price check passes. Products without a clean landed
 * quote (missing weight/HS) or an image are skipped so the feed stays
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

    // Same engine the product page uses → feed price matches the page.
    // Guarded so a single product's pricing hiccup can't 500 the whole feed.
    let landed: Awaited<ReturnType<typeof calculateLandedCost>>;
    try {
      landed = await calculateLandedCost({
        productId: r.id,
        qty: 1,
        buyerCountry: "US",
        buyerCurrency: "USD",
      });
    } catch {
      continue;
    }
    if (!landed.ok) continue; // skip pieces we can't quote a clean price for

    const availability =
      !r.madeToOrder && r.stockQty !== null && r.stockQty <= 0 ? "out_of_stock" : "in_stock";

    items.push({
      id: r.id,
      title: r.titleEn,
      description: r.descriptionEn ?? r.titleEn,
      link: `${siteInfo.url}/products/${r.slug}`,
      imageLink,
      priceMajor: landed.quote.totalMinor / 100,
      currency: "USD",
      brand: r.sellerBusinessName ?? siteInfo.brandName,
      availability,
      productType: r.categoryName ?? undefined,
    });
  }

  return new Response(buildGoogleMerchantXml(items), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=1800",
    },
  });
}
