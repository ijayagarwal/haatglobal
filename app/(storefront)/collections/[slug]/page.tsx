import { and, asc, eq, inArray, isNotNull, lte } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductCard, type ProductCardItem } from "@/components/buyer/product/ProductCard";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  collectionProducts,
  collections,
  productMedia,
  products,
  sellers,
  users,
} from "@/lib/db/schema";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ slug: string }>;

async function loadCollection(slug: string) {
  const [row] = await db
    .select()
    .from(collections)
    .where(
      and(
        eq(collections.slug, slug),
        isNotNull(collections.publishedAt),
        lte(collections.publishedAt, new Date()),
      ),
    )
    .limit(1);
  return row;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const col = await loadCollection(slug);
  if (!col) return { title: "Collection" };
  const description = col.introEn
    ? col.introEn.slice(0, 200)
    : `${col.nameEn} on haat — made in India, by hand.`;
  const canonical = `${siteInfo.url}/collections/${col.slug}`;
  return {
    title: col.nameEn,
    description,
    alternates: { canonical },
    openGraph: {
      title: col.nameEn,
      description,
      url: canonical,
      type: "website",
      images: col.heroImageUrl ? [{ url: col.heroImageUrl, alt: col.nameEn }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: col.nameEn,
      description,
      images: col.heroImageUrl ? [col.heroImageUrl] : undefined,
    },
  };
}

/**
 * /collections/[slug] — Design System v2 §09 B-01 / Build Spec §6.1.
 *
 * Magazine-style layout: full-bleed editorial hero with tinted overlay +
 * kicker + name + intro paragraph; below, a 3-column grid of the
 * curator's picks in their chosen order. No sidebar filters — collections
 * are *finished* views, not browse surfaces.
 *
 * Unpublished collections (publishedAt IS NULL) 404. Products that became
 * unpublished after curation are filtered out at query time so the grid
 * never shows a dead listing.
 */
export default async function CollectionPage({ params }: { params: Params }) {
  const { slug } = await params;
  const col = await loadCollection(slug);
  if (!col) notFound();

  const profile = await getProfile();
  const [rows, wishlistIds] = await Promise.all([
    db
      .select({
        id: products.id,
        slug: products.slug,
        titleEn: products.titleEn,
        basePriceInr: products.basePriceInr,
        giTagCertified: products.giTagCertified,
        giTagRegion: products.giTagRegion,
        exportReadinessScore: products.exportReadinessScore,
        sellerTier: sellers.tier,
        sellerName: users.name,
        sellerBusinessName: sellers.businessName,
        sellerCity: sellers.city,
        sellerState: sellers.state,
        position: collectionProducts.position,
      })
      .from(collectionProducts)
      .innerJoin(products, eq(products.id, collectionProducts.productId))
      .innerJoin(sellers, eq(sellers.id, products.sellerId))
      .leftJoin(users, eq(users.id, sellers.userId))
      .where(and(eq(collectionProducts.collectionId, col.id), eq(products.status, "published")))
      .orderBy(asc(collectionProducts.position)),
    getWishlistProductIds(profile?.id ?? null),
  ]);

  // Primary photos in one IN-query.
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
          .where(and(inArray(productMedia.productId, productIds), eq(productMedia.isPrimary, true)))
          .orderBy(asc(productMedia.position));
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
    exportReadinessScore: r.exportReadinessScore,
    sellerTier: r.sellerTier,
    sellerName: r.sellerName ?? r.sellerBusinessName ?? "Artisan",
    sellerLocation:
      r.sellerCity && r.sellerState
        ? `${r.sellerCity}, ${r.sellerState}`
        : (r.sellerCity ?? r.sellerState ?? null),
    primaryPhoto: photoByProduct.get(r.id) ?? null,
  }));

  const isAuthenticated = profile !== null;
  const heroStyle = col.heroImageUrl
    ? ({
        backgroundImage: `linear-gradient(to top, rgba(20,17,12,0.7), rgba(20,17,12,0.25)), url(${col.heroImageUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
      } as const)
    : ({ backgroundColor: col.heroOverlayTint ?? "var(--color-bone-d)" } as const);

  return (
    <article>
      {/* Magazine cover */}
      <section className="relative flex min-h-[55vh] items-end overflow-hidden" style={heroStyle}>
        <div className="mx-auto w-full max-w-[1080px] px-6 py-14 md:px-8 md:py-20">
          {col.kicker && (
            <p
              className={`text-label mb-3 uppercase tracking-[2px] ${
                col.heroImageUrl ? "text-paper/80" : "text-stone"
              }`}
            >
              {col.kicker}
            </p>
          )}
          <h1
            className={`font-serif text-hero leading-[0.95] tracking-[-2px] ${
              col.heroImageUrl ? "text-paper" : "text-ink"
            }`}
          >
            {col.nameEn}
          </h1>
        </div>
      </section>

      {/* Editorial intro */}
      {col.introEn && (
        <section className="mx-auto max-w-2xl px-6 py-14 md:px-8 md:py-20">
          <p className="font-serif text-[20px] text-ink leading-relaxed">{col.introEn}</p>
        </section>
      )}

      {/* Curator's picks */}
      <section className="mx-auto max-w-[1280px] px-6 pb-20 md:px-8 md:pb-24">
        <header className="border-mist mb-10 flex items-baseline justify-between border-t pt-6">
          <p className="text-label text-stone uppercase tracking-[2px]">The pieces</p>
          <p className="text-caption text-stone tabular-nums">{items.length}</p>
        </header>
        {items.length === 0 ? (
          <p className="text-body text-stone">
            Nothing in this collection is available right now. Check back soon.
          </p>
        ) : (
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:grid-cols-3">
            {items.map((item) => (
              <li key={item.id}>
                <ProductCard
                  item={item}
                  initialSaved={wishlistIds.has(item.id)}
                  isAuthenticated={isAuthenticated}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
