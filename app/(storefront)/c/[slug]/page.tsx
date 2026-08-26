import { and, asc, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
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
import { totalPagesFor } from "@/lib/buyer/pagination";
import { isLiveCategory } from "@/lib/categories/live";
import { loadSubcategoriesFor } from "@/lib/categories/subcategory-registry";
import { db } from "@/lib/db/client";
import { categories, productMedia, products, sellers, users } from "@/lib/db/schema";
import { resolveCurrency } from "@/lib/preferences/currency";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { breadcrumbJsonLd, itemListJsonLd } from "@/lib/seo/json-ld";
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
 * Subcategory shelves (lib/categories/subcategories.ts) render as chips
 * above the grid (`?sub=`); origin region and material filters remain
 * deferred. The other filters (price, GI, tier, ship-to) are the ones the
 * spec calls out *and* we can answer truthfully from the catalogue today.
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
  const base = `${siteInfo.url}/c/${cat.slug}`;

  // P6.C049 — filtered category URLs noindex so Google doesn't split crawl
  // budget across thousands of permutations. `page` is deliberately NOT a
  // filter here: it's a window onto the same catalogue, not a facet.
  const hasFilters = Object.keys(sp).some(
    (k) => sp[k] !== undefined && sp[k] !== "" && k !== "page",
  );

  // Pagination self-canonicalises. Pointing page 2 at page 1 (what this did
  // before) tells Google the two are the same page, so it consolidates them
  // and every product only reachable from page 2 onward goes undiscovered.
  // Each page is its own indexable URL; rel=prev/next in <Pagination /> ties
  // the sequence together.
  const pageParam = typeof sp.page === "string" ? Number.parseInt(sp.page, 10) : 1;
  const pageNumber = Number.isFinite(pageParam) && pageParam > 1 ? pageParam : 1;
  const canonical = pageNumber > 1 ? `${base}?page=${pageNumber}` : base;
  const title = pageNumber > 1 ? `${cat.nameEn} — page ${pageNumber}` : cat.nameEn;

  return {
    title,
    description,
    alternates: { canonical },
    robots: hasFilters ? { index: false, follow: true } : undefined,
    openGraph: {
      title,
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

  // Shelf chips — curated config PLUS admin-approved seller proposals, so an
  // approved shelf filters here with no deploy. `sub` is validated against
  // the merged list (a stale/foreign slug is treated as "All").
  const shelves = await loadSubcategoriesFor(cat.slug);
  const activeShelf = shelves.find((s) => s.slug === query.sub)?.slug ?? null;

  // ---- Build the products query from the parsed filters. ----------
  const conditions = [eq(products.categoryId, cat.id), eq(products.status, "published")];

  if (activeShelf) {
    conditions.push(eq(products.subcategorySlug, activeShelf));
  }
  if (query.giOnly) {
    conditions.push(eq(products.giTagCertified, true));
  }
  // Bulk vs single-order. `bulk` → listings that take a wholesale quote;
  // `simple` → listings a buyer can order as a single unit (not bulk-only).
  if (query.orderMode === "bulk") {
    conditions.push(eq(products.rfqEnabled, true));
  } else if (query.orderMode === "simple") {
    conditions.push(eq(products.bulkOnly, false));
  }
  if (query.priceMinInr !== null) {
    // basePriceInr in DB is paise (INR × 100).
    conditions.push(gte(products.basePriceInr, query.priceMinInr * 100));
  }
  if (query.priceMaxInr !== null) {
    conditions.push(lte(products.basePriceInr, query.priceMaxInr * 100));
  }
  // Tier + ship-to used to be filtered in memory AFTER the page slice, which
  // meant a filtered page could come back short (or empty) while more rows
  // matched further down. In SQL they're exact — and page numbers need an
  // exact count to be honest.
  if (query.tiers.length > 0) {
    conditions.push(inArray(sellers.tier, query.tiers));
  }
  if (query.shipTo) {
    conditions.push(sql`${products.shipToCountryCodes} @> ARRAY[${query.shipTo}]::text[]`);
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

  const offset = (query.page - 1) * PAGE_SIZE;

  // Exact match count drives the numbered pagination below. Same WHERE as
  // the page query, so "Page 3 of 7" is a promise we can keep.
  const [{ total }] = await db
    .select({ total: count() })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(...conditions));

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
      bulkOnly: products.bulkOnly,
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
    .limit(PAGE_SIZE)
    .offset(offset);

  const totalPages = totalPagesFor(total, PAGE_SIZE);
  const filtered = rows;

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
    sellerName: sellerDisplayName({
      businessName: r.sellerBusinessName,
      personalName: r.sellerName,
    }),
    sellerLocation:
      r.sellerCity && r.sellerState
        ? `${r.sellerCity}, ${r.sellerState}`
        : (r.sellerCity ?? r.sellerState ?? null),
    primaryPhoto: primaryByProduct.get(r.id) ?? null,
    bulkOnly: r.bulkOnly,
  }));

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
  // Breadcrumbs are a live rich result and the taxonomy path is what lets a
  // retrieval engine place this category inside the catalogue.
  const breadcrumbLd = breadcrumbJsonLd([
    { name: "Home", url: siteInfo.url },
    { name: "Categories", url: `${siteInfo.url}/c` },
    { name: cat.nameEn, url: `${siteInfo.url}/c/${cat.slug}` },
  ]);
  const itemListLd = itemListJsonLd(
    gridItems
      .filter((g) => g.slug)
      .map((g) => ({ name: g.titleEn, url: `${siteInfo.url}/products/${g.slug}` })),
  );

  return (
    <article className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      {breadcrumbLd && (
        <script
          type="application/ld+json"
          // biome-ignore lint/security/noDangerouslySetInnerHtml: typed payload via lib/seo/json-ld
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
      <CategoryHero category={cat} />

      <RecentlyViewedStrip items={recentlyViewedInCategory} kicker="Recently viewed" />

      <div className="mt-10 grid gap-10 md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="md:sticky md:top-6 md:self-start">
          <CategoryFilters
            categorySlug={cat.slug}
            query={query}
            resultCount={total}
            clearAllHref={clearAllHref}
          />
        </aside>

        <div className="min-w-0">
          {/* Shelf chips — the subcategories inside this category. Plain
              links so state stays in the URL like every other filter. */}
          {shelves.length > 0 && (
            <nav aria-label="Shelves" className="mb-6 flex flex-wrap gap-2">
              <Link
                href={buildCategoryHref(cat.slug, { ...query, sub: null, page: 1 })}
                aria-current={activeShelf === null ? "page" : undefined}
                className={`rounded-pill border px-3.5 py-1.5 text-body-sm transition-colors ${
                  activeShelf === null
                    ? "border-ink bg-ink text-paper"
                    : "border-mist text-stone hover:border-ink hover:text-ink"
                }`}
              >
                All
              </Link>
              {shelves.map((s) => (
                <Link
                  key={s.slug}
                  href={buildCategoryHref(cat.slug, { ...query, sub: s.slug, page: 1 })}
                  aria-current={activeShelf === s.slug ? "page" : undefined}
                  className={`rounded-pill border px-3.5 py-1.5 text-body-sm transition-colors ${
                    activeShelf === s.slug
                      ? "border-ink bg-ink text-paper"
                      : "border-mist text-stone hover:border-ink hover:text-ink"
                  }`}
                >
                  {s.label}
                </Link>
              ))}
            </nav>
          )}

          <ProductGrid
            items={gridItems}
            pagination={{
              currentPage: query.page,
              totalPages,
              totalItems: total,
              hrefForPage: (p) => buildCategoryHref(cat.slug, { ...query, page: p }),
            }}
            wishlistIds={wishlistIds}
            isAuthenticated={profile !== null}
            displayCurrency={displayCurrency}
            empty={
              gridItems.length === 0
                ? hasActiveQueryFilters(query) || activeShelf !== null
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
    q.shipTo !== null ||
    q.orderMode !== null
  );
}
