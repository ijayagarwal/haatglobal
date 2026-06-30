import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { CategoryFilters } from "@/components/buyer/category/CategoryFilters";
import { CategoryHero } from "@/components/buyer/category/CategoryHero";
import { ProductGrid } from "@/components/buyer/category/ProductGrid";
import { RecentlyViewedStrip } from "@/components/buyer/home/RecentlyViewedStrip";
import { getProfile } from "@/lib/auth/session";
import {
  buildCategoryHref,
  type CategoryQuery,
  PAGE_SIZE,
  parseCategoryQuery,
} from "@/lib/buyer/category-query";
import { isLiveCategory } from "@/lib/categories/live";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers, users } from "@/lib/db/schema";
import { resolveCurrency } from "@/lib/preferences/currency";
import { itemListJsonLd } from "@/lib/seo/json-ld";
import { siteInfo } from "@/lib/site-info";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { loadRecentlyViewedInCategory } from "@/lib/view-history/read";
import { getWishlistProductIds } from "@/lib/wishlist/query";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

// Always render at request time so the not-yet-live redirect below is a real
// HTTP redirect, never a statically optimized 200 shell.
export const dynamic = "force-dynamic";

/**
 * Category landing page — Design System v2 §09 B-03 / Spec §7.
 *
 * `/c/{slug}` (e.g. `/c/handwoven-textiles`) renders an editorial hero, a
 * sticky filter sidebar, and a 3-column product grid (24/page).
 *
 * Filters live in the URL so every state is shareable + back-button-safe.
 * The pure parser sits in `lib/buyer/category-query.ts` so tests don't
 * import the DB stack. The page builds a Drizzle query from the parsed
 * filters and hands the rows off to <ProductGrid />.
 *
 * Sub-categories, origin region, and material filters are intentionally
 * not exposed at MVP — we don't yet have the data shape for them. The
 * filters we ship (price, GI, tier, ship-to) are the ones the spec calls
 * out *and* we can answer truthfully from the seeded catalogue today.
 */

async function loadCategory(slug: string) {
  const [row] = await db
    .select()
    .from(categories)
    .where(and(eq(categories.slug, slug), eq(categories.active, true)))
    .limit(1);
  return row;
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const cat = await loadCategory(slug);
  if (!cat) return { title: "Category" };
  const description = cat.descriptionEn ?? `${cat.nameEn} on haat — made in India, by hand.`;
  const canonical = `${siteInfo.url}/c/${cat.slug}`;
  // P6.C049 — filtered category URLs noindex so Google doesn't
  // split crawl budget across thousands of permutations. The
  // canonical stays at the bare /c/[slug] so link equity flows
  // back to the unfiltered landing.
  const hasFilters = Object.keys(sp).some(
    (k) => sp[k] !== undefined && sp[k] !== "" && k !== "page",
  );
  return {
    title: cat.nameEn,
    description,
    alternates: { canonical },
    robots: hasFilters ? { index: false, follow: true } : undefined,
    openGraph: {
      title: cat.nameEn,
      description,
      url: canonical,
      type: "website",
    },
  };
}

export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { slug } = await params;
  const cat = await loadCategory(slug);
  if (!cat) notFound();
  // Not-yet-live category → drop the buyer onto the categories page at the
  // vote section, where they can upvote it. The taxonomy row still exists;
  // it's just not browsable yet.
  if (!isLiveCategory(cat.slug)) redirect("/c#vote");

  const raw = await searchParams;
  const query = parseCategoryQuery(raw);

  // ---- Build the products query from the parsed filters. ----------
  const conditions = [eq(products.categoryId, cat.id), eq(products.status, "published")];

  if (query.giOnly) {
    conditions.push(eq(products.giTagCertified, true));
  }
  if (query.priceMinInr !== null) {
    // basePriceInr in DB is paise (INR × 100).
    conditions.push(gte(products.basePriceInr, query.priceMinInr * 100));
  }
  if (query.priceMaxInr !== null) {
    conditions.push(lte(products.basePriceInr, query.priceMaxInr * 100));
  }

  // Drizzle order-by per sort.
  const orderBy = (() => {
    switch (query.sort) {
      case "price-asc":
        return [asc(products.basePriceInr)];
      case "price-desc":
        return [desc(products.basePriceInr)];
      case "ers":
        return [desc(products.exportReadinessScore), desc(products.publishedAt)];
      default:
        return [desc(products.publishedAt)];
    }
  })();

  // One extra row to know if a "Load more" page exists. We don't render
  // server-side pagination links yet — the grid uses a `?page=N+1` link.
  const limit = PAGE_SIZE + 1;
  const offset = (query.page - 1) * PAGE_SIZE;

  // Conditionally filter on tier / ship-to via the seller join.
  // Drizzle's `and(...conditions)` reads cleanly here.
  const rows = await db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      basePriceInr: products.basePriceInr,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      exportReadinessScore: products.exportReadinessScore,
      shipToCountryCodes: products.shipToCountryCodes,
      sellerTier: sellers.tier,
      sellerName: users.name,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
      sellerState: sellers.state,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(and(...conditions))
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

  const hasMore = rows.length > PAGE_SIZE;
  const pageRows = hasMore ? rows.slice(0, PAGE_SIZE) : rows;

  // In-memory filter on tier + ship-to (small N at MVP; keeps the query
  // simple). When the catalogue grows we lift these into the WHERE clause.
  const filtered = pageRows.filter((r) => {
    if (query.tiers.length > 0 && !query.tiers.includes(r.sellerTier)) return false;
    if (query.shipTo && !(r.shipToCountryCodes ?? []).includes(query.shipTo)) return false;
    return true;
  });

  // ---- Hydrate the primary photo per product (one query). ----------
  const productIds = filtered.map((r) => r.id);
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
          .where(eq(productMedia.isPrimary, true));
  const primaryByProduct = new Map<string, { url: string; alt: string }>();
  for (const m of mediaRows) {
    if (!productIds.includes(m.productId)) continue;
    primaryByProduct.set(m.productId, {
      url: m.url ?? productPhotoPublicUrl(m.storagePath),
      alt: m.alt ?? "",
    });
  }

  const gridItems = filtered.map((r) => ({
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
    primaryPhoto: primaryByProduct.get(r.id) ?? null,
  }));

  const nextPageHref = hasMore
    ? buildCategoryHref(cat.slug, { ...query, page: query.page + 1 })
    : null;
  const clearAllHref = buildCategoryHref(cat.slug, {});

  const profile = await getProfile();
  const [wishlistIds, recentlyViewedInCategory, displayCurrency] = await Promise.all([
    getWishlistProductIds(profile?.id ?? null),
    profile ? loadRecentlyViewedInCategory(profile.id, cat.id) : Promise.resolve([]),
    resolveCurrency(),
  ]);

  // ItemList structured data — the products on this page as an ordered list,
  // so search engines read the category as a product listing (and may show a
  // carousel rich result).
  const itemListLd = itemListJsonLd(
    gridItems
      .filter((g) => g.slug)
      .map((g) => ({ name: g.titleEn, url: `${siteInfo.url}/products/${g.slug}` })),
  );

  return (
    <article className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      {itemListLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD payload from typed input via lib/seo/json-ld
          dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListLd) }}
        />
      )}
      <CategoryHero category={cat} />

      <RecentlyViewedStrip items={recentlyViewedInCategory} kicker="Recently viewed" />

      <div className="mt-10 grid gap-10 md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="md:sticky md:top-6 md:self-start">
          <CategoryFilters
            categorySlug={cat.slug}
            query={query}
            resultCount={gridItems.length}
            clearAllHref={clearAllHref}
          />
        </aside>

        <ProductGrid
          items={gridItems}
          nextPageHref={nextPageHref}
          wishlistIds={wishlistIds}
          isAuthenticated={profile !== null}
          displayCurrency={displayCurrency}
          empty={
            gridItems.length === 0
              ? hasActiveQueryFilters(query)
                ? {
                    headline: "Nothing matches those filters.",
                    body: "Loosen one or two, or clear them all to see what's in this category.",
                    clearAllHref,
                  }
                : {
                    headline: "This category is being prepared.",
                    body: "The first wave of verified sellers in this category is onboarding now. Their pieces start landing soon — follow the journal so you're the first to see.",
                    clearAllHref,
                  }
              : null
          }
        />
      </div>
    </article>
  );
}

function hasActiveQueryFilters(q: CategoryQuery): boolean {
  return (
    q.giOnly ||
    q.priceMinInr !== null ||
    q.priceMaxInr !== null ||
    q.tiers.length > 0 ||
    q.shipTo !== null
  );
}
