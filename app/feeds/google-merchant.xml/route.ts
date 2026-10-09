import { and, eq, isNotNull } from "drizzle-orm";
import { findSubcategory } from "@/lib/categories/subcategories";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, productVariants, sellers } from "@/lib/db/schema";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import { quoteRateFromCard } from "@/lib/integrations/logistics/mock";
import { buildGoogleMerchantXml, type ProductFeedItem } from "@/lib/seo/product-feed";
import { getSettings } from "@/lib/settings";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";

/**
 * /feeds/google-merchant.xml — Google Merchant Center product feed (US/USD).
 *
 * Submit this URL in Merchant Center as a scheduled-fetch feed. Each item's
 * price is the SAME USD list price the product page shows Google's US
 * crawler (currency localises by location; shipping/duties itemise at
 * checkout), so feed == page and Merchant Center's price check passes.
 *
 * Apparel compliance: products on a size-required shelf (subcategories.ts)
 * emit ONE OFFER PER SIZE VARIANT with item_group_id + g:size + g:gender +
 * g:age_group — Google requires size on every apparel offer. Other products
 * emit a single offer, with google_product_category from the shelf config
 * where an honest node exists.
 *
 * Products without a price or an image are skipped so the feed stays
 * approval-clean.
 *
 * force-dynamic: with `revalidate` this route was PRERENDERED AT BUILD
 * TIME, so any pending DB migration (a column the query selects that prod
 * doesn't have yet) failed the whole deploy. Rendering per-request
 * decouples builds from schema state; the s-maxage header below keeps the
 * CDN serving a cached copy between Google's fetches.
 */
export const dynamic = "force-dynamic";

const MAX_ITEMS = 5000;

export async function GET() {
  // The admin rate card — the same one checkout charges.
  const shippingCard = await getSettings("shipping");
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
      subcategorySlug: products.subcategorySlug,
      sellerBusinessName: sellers.businessName,
      categoryName: categories.nameEn,
      categorySlug: categories.slug,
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

  // Variants for the whole feed in one query — needed to expand apparel
  // products into one offer per size.
  const variantRows = await db
    .select({
      id: productVariants.id,
      productId: productVariants.productId,
      attributes: productVariants.attributes,
      priceDeltaInr: productVariants.priceDeltaInr,
      available: productVariants.available,
      stock: productVariants.stock,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(and(eq(products.status, "published"), isNotNull(products.slug)));
  const variantsByProduct = new Map<string, typeof variantRows>();
  for (const v of variantRows) {
    const list = variantsByProduct.get(v.productId) ?? [];
    list.push(v);
    variantsByProduct.set(v.productId, list);
  }

  const usd = (inrMinor: number) => convertInrMinor(inrMinor, "USD", staticFxSnapshot()) / 100;

  const items: ProductFeedItem[] = [];
  for (const r of rows) {
    if (!r.slug) continue;
    const imageLink = r.mediaUrl ?? (r.mediaPath ? productPhotoPublicUrl(r.mediaPath) : null);
    if (!imageLink) continue; // image_link is required
    if (r.basePriceInr === null || r.basePriceInr <= 0) continue; // price is required

    const availability =
      !r.madeToOrder && r.stockQty !== null && r.stockQty <= 0 ? "out_of_stock" : "in_stock";

    // Real per-item US shipping from the same rate table checkout uses —
    // Merchant Center verifies advertised shipping against checkout, so a
    // 0.00 teaser would be a misrepresentation violation. No weight on
    // file → omit the attribute (account-level settings apply).
    let shippingUsMajor: number | undefined;
    if (r.weightG && r.weightG > 0) {
      const rate = quoteRateFromCard(shippingCard, {
        fromCountry: "IN",
        toCountry: "US",
        weightG: r.weightG,
        declaredValueInrMinor: r.basePriceInr,
      });
      if (rate.ok) {
        shippingUsMajor = usd(rate.rate.amountInrMinor);
      }
    }

    const shelf = findSubcategory(r.categorySlug, r.subcategorySlug);
    const base: ProductFeedItem = {
      id: r.id,
      title: r.titleEn,
      description: r.descriptionEn ?? r.titleEn,
      link: `${siteInfo.url}/products/${r.slug}`,
      imageLink,
      priceMajor: usd(r.basePriceInr),
      currency: "USD",
      brand: r.sellerBusinessName ?? siteInfo.brandName,
      availability,
      productType: r.categoryName ?? undefined,
      shippingUsMajor,
      googleProductCategory: shelf?.googleCategory,
      gender: shelf?.gender,
      ageGroup: shelf?.gender ? (shelf.ageGroup ?? "adult") : undefined,
    };

    // Apparel shelves: expand to one offer per size variant. Google rejects
    // apparel offers without a size, so a legacy product with no size
    // variants still emits its base offer (it will warn, not block others).
    const sizeVariants = shelf?.requiresSize
      ? (variantsByProduct.get(r.id) ?? []).filter((v) => {
          const size = v.attributes?.size ?? v.attributes?.Size;
          return typeof size === "string" && size.trim().length > 0;
        })
      : [];

    if (sizeVariants.length > 0) {
      for (const v of sizeVariants) {
        const size = (v.attributes?.size ?? v.attributes?.Size ?? "").trim();
        items.push({
          ...base,
          id: `${r.id}-${v.id}`,
          itemGroupId: r.id,
          size,
          priceMajor: usd(r.basePriceInr + (v.priceDeltaInr ?? 0)),
          availability: v.available && v.stock > 0 ? "in_stock" : "out_of_stock",
        });
      }
    } else {
      items.push(base);
    }
  }

  return new Response(buildGoogleMerchantXml(items), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      // s-maxage: Vercel's CDN caches the dynamic response for 30 min and
      // serves stale for an hour while revalidating — same effective cost
      // as the old build-time ISR without coupling builds to the DB schema.
      "Cache-Control": "public, max-age=0, s-maxage=1800, stale-while-revalidate=3600",
    },
  });
}
