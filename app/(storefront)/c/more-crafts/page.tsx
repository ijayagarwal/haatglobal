import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { Metadata } from "next";
import { ProductGrid } from "@/components/buyer/category/ProductGrid";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { resolveCurrency } from "@/lib/preferences/currency";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { getWishlistProductIds } from "@/lib/wishlist/query";

export const metadata: Metadata = {
  title: "More crafts",
  description:
    "Crafts beyond the usual categories — tech, tools, and the long tail of what India's makers create.",
  alternates: { canonical: `${siteInfo.url}/c/more-crafts` },
};

/**
 * /c/more-crafts — the catch-all browse surface for listings a seller filed
 * under a custom ("Other") category. These products carry no curated
 * categoryId, so they don't appear under any /c/[slug]; this page is how
 * buyers find them. Static segment, so it wins over the /c/[slug] dynamic
 * route.
 */
export default async function MoreCraftsPage() {
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      basePriceInr: products.basePriceInr,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      bulkOnly: products.bulkOnly,
      exportReadinessScore: products.exportReadinessScore,
      customCategory: products.customCategory,
      sellerTier: sellers.tier,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.status, "published"), isNotNull(products.customCategory)))
    .orderBy(desc(products.publishedAt))
    .limit(60);

  const productIds = rows.map((r) => r.id);
  const mediaRows =
    productIds.length === 0
      ? []
      : await db
          .select({
            productId: productMedia.productId,
            storagePath: productMedia.storagePath,
            url: productMedia.url,
            alt: productMedia.alt,
          })
          .from(productMedia)
          .where(
            and(inArray(productMedia.productId, productIds), eq(productMedia.isPrimary, true)),
          );
  const photoByProduct = new Map<string, { url: string; alt: string }>();
  for (const m of mediaRows) {
    if (!photoByProduct.has(m.productId)) {
      photoByProduct.set(m.productId, {
        url: m.url ?? productPhotoPublicUrl(m.storagePath),
        alt: m.alt ?? "",
      });
    }
  }

  const items: ProductCardItem[] = rows.map((r) => ({
    id: r.id,
    slug: r.slug ?? "",
    titleEn: r.titleEn,
    basePriceInr: r.basePriceInr,
    giTagCertified: r.giTagCertified,
    giTagRegion: r.giTagRegion,
    bulkOnly: r.bulkOnly,
    exportReadinessScore: r.exportReadinessScore,
    sellerTier: r.sellerTier,
    sellerName: sellerDisplayName({
      businessName: r.sellerBusinessName,
      personalName: r.sellerName,
    }),
    sellerLocation:
      r.sellerCity && r.sellerState
        ? `${r.sellerCity}, ${r.sellerState}`
        : (r.sellerCity ?? r.sellerState ?? null),
    primaryPhoto: photoByProduct.get(r.id) ?? null,
  }));

  const profile = await getProfile();
  const [wishlistIds, displayCurrency] = await Promise.all([
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
  ]);

  return (
    <article className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      <header className="mb-10 md:mb-12">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">More crafts</p>
        <h1 className="font-serif text-h2 text-ink leading-tight">Beyond the usual categories.</h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          Tech, tools, and the long tail of what India's makers create — pieces our sellers filed
          under their own category.
        </p>
      </header>

      <ProductGrid
        items={items}
        wishlistIds={wishlistIds}
        isAuthenticated={profile !== null}
        displayCurrency={displayCurrency}
        empty={
          items.length === 0
            ? {
                headline: "Nothing here yet.",
                body: "When sellers list crafts outside the usual categories, they land here.",
                clearAllHref: "/c",
              }
            : null
        }
      />
    </article>
  );
}
