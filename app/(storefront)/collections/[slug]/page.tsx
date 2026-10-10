import { and, asc, desc, eq, inArray, isNotNull, lte } from "drizzle-orm";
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
import { resolveCurrency } from "@/lib/preferences/currency";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { breadcrumbJsonLd, itemListJsonLd } from "@/lib/seo/json-ld";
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

// The fields the page header + metadata actually read — lets a real
// collection row OR the synthetic GI header flow through one code path.
type DisplayCollection = {
  id: string;
  slug: string;
  nameEn: string;
  kicker: string | null;
  introEn: string | null;
  heroImageUrl: string | null;
  heroOverlayTint: string | null;
};

// GI Treasures is dynamic: every GI-certified published piece belongs in
// it, so it's never a hand-curated collectionProducts list. This synthetic
// header drives the hero/intro even if no "gi-treasures" collection row
// exists (e.g. after seed cleanup).
const GI_SLUG = "gi-treasures";
const GI_DISPLAY: DisplayCollection = {
  id: GI_SLUG,
  slug: GI_SLUG,
  nameEn: "GI Treasures",
  kicker: "Geographically protected",
  introEn:
    "Pieces carrying a Geographical Indication — a craft legally tied to its place of origin and verified against India's official GI registry. The brass mark beside the price is the government's, not ours.",
  heroImageUrl: null,
  heroOverlayTint: null,
};

const cardColumns = {
  id: products.id,
  slug: products.slug,
  titleEn: products.titleEn,
  basePriceInr: products.basePriceInr,
  giTagCertified: products.giTagCertified,
  giTagRegion: products.giTagRegion,
  bulkOnly: products.bulkOnly,
  exportReadinessScore: products.exportReadinessScore,
  sellerTier: sellers.tier,
  sellerName: users.name,
  sellerBusinessName: sellers.businessName,
  sellerCity: sellers.city,
  sellerState: sellers.state,
} as const;

/** Curated picks for a normal collection, in curator order. */
function loadCuratedRows(collectionId: string) {
  return db
    .select(cardColumns)
    .from(collectionProducts)
    .innerJoin(products, eq(products.id, collectionProducts.productId))
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(collectionProducts.collectionId, collectionId), eq(products.status, "published")))
    .orderBy(asc(collectionProducts.position));
}

/** Every GI-certified published piece, best export-readiness first. */
function loadGiTreasureRows() {
  return db
    .select(cardColumns)
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(eq(products.status, "published"), eq(products.giTagCertified, true)))
    .orderBy(desc(products.exportReadinessScore), desc(products.publishedAt))
    .limit(60);
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const col: DisplayCollection | undefined =
    slug === GI_SLUG ? ((await loadCollection(slug)) ?? GI_DISPLAY) : await loadCollection(slug);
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
  const isGi = slug === GI_SLUG;
  // GI Treasures resolves dynamically; a real "gi-treasures" collection row
  // (if present) supplies the hero/intro, else the synthetic header does.
  const col: DisplayCollection | undefined = isGi
    ? ((await loadCollection(slug)) ?? GI_DISPLAY)
    : await loadCollection(slug);
  if (!col) notFound();

  const profile = await getProfile();
  const [rows, wishlistIds, displayCurrency] = await Promise.all([
    isGi ? loadGiTreasureRows() : loadCuratedRows(col.id),
    getWishlistProductIds(profile?.id ?? null),
    resolveCurrency(),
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

  // Breadcrumbs are still a live rich result, and the trail is what places
  // this collection inside the site rather than leaving it a stray URL.
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: siteInfo.url },
    { name: "Collections", url: `${siteInfo.url}/collections` },
    { name: col.nameEn, url: `${siteInfo.url}/collections/${col.slug}` },
  ]);
  const itemListLd = itemListJsonLd(
    items
      .filter((i) => i.slug)
      .map((i) => ({ name: i.titleEn, url: `${siteInfo.url}/products/${i.slug}` })),
  );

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
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
        />
      )}
      {itemListLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
        />
      )}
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
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-x-6 sm:gap-y-6 lg:grid-cols-3">
            {items.map((item) => (
              <li key={item.id}>
                <ProductCard
                  item={item}
                  initialSaved={wishlistIds.has(item.id)}
                  isAuthenticated={isAuthenticated}
                  displayCurrency={displayCurrency}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
