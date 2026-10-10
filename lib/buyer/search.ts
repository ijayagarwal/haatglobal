import "server-only";

/**
 * /search query pipeline (P3.C022-C023).
 *
 * Today:
 *   1. Embed the query string via the same provider used at write time
 *      (`lib/ai/embeddings/index.ts`); deterministic mock in dev, real
 *      Voyage/OpenAI swap when EMBEDDING_PROVIDER=real lands.
 *   2. pgvector `<->` ORDER BY against products.search_embedding gives
 *      the top-100 candidates by Euclidean distance (monotone with cosine
 *      on L2-normalised vectors — true for both the mock and the real
 *      providers we plan to swap in).
 *   3. Every buyer filter is a WHERE clause (lib/buyer/browse-sql.ts, shared
 *      with the category page), applied before the candidate pool is cut.
 *   4. Re-sort the pool if the buyer chose anything other than `relevance`.
 *      With no query, the sort is the SQL ORDER BY itself.
 *   5. Slice to the page window (24/page).
 *
 * Tomorrow (deferred — tracked in BACKLOG):
 *   • Claude semantic re-rank — top-50 candidates re-scored by Haiku 4.5
 *     for relevance × tier × ERS, returning the top-24. Plan §P3.C023
 *     calls for this with aggressive caching; we need Redis (P4.C026)
 *     before the cache is honest. Until then the pgvector ranking is
 *     already good in dev because the mock embedder is deterministic.
 *   • "Most loved" sort — needs review counts (P5).
 *
 * Empty query: skips the embedding step + ORDER BY <->. Returns recent
 * published products with the same filter + sort + page logic. So /search
 * with no `q` is also useful as a "browse everything" surface.
 */

import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { getEmbeddingProvider } from "@/lib/ai/embeddings/index";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { sellerDisplayName, sellerDisplayNameOrNull } from "@/lib/seller/display-name";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { browseConditions, browseOrderBy } from "./browse-sql";
import { rankByLexicalScore } from "./search-lexical";
import type { SearchQuery } from "./search-query";

export type SearchPage = {
  items: ProductCardItem[];
  totalCandidates: number;
  hasMore: boolean;
  /**
   * Matches available to page through. For a keyword query that's the
   * ranked candidate pool (capped at CANDIDATE_LIMIT — we can only page
   * what we ranked); for browse mode it's the exact DB count.
   */
  totalItems: number;
  appliedClaudeRerank: false;
};

const CANDIDATE_LIMIT = 100;

export async function runSearch(query: SearchQuery, pageSize: number): Promise<SearchPage> {
  // Every filter is SQL (lib/buyer/browse-sql.ts — shared with the category
  // page), so a filtered page is never short and the count is exact.
  const conditions = [eq(products.status, "published"), ...browseConditions(query)];

  // Sort + pgvector branch.
  const orderBy = await buildOrderBy(query);

  // For pgvector queries we ask for the candidate pool + 1 row of "is
  // there a next page". When there's no q at all we just paginate by
  // publishedAt directly so we don't pay the candidate-pool fee.
  const hardLimit = query.q ? CANDIDATE_LIMIT : pageSize;
  const offset = query.q ? 0 : (query.page - 1) * pageSize;

  // Browse mode pages straight off the DB, so it needs its own count. A
  // keyword query pages within the ranked candidate pool instead (below).
  const totalPromise = query.q
    ? Promise.resolve(null)
    : db
        .select({ total: count() })
        .from(products)
        .innerJoin(sellers, eq(sellers.id, products.sellerId))
        .where(and(...conditions))
        .then((r) => r[0]?.total ?? 0);

  const rawRows = await db
    .select({
      id: products.id,
      slug: products.slug,
      titleEn: products.titleEn,
      descriptionEn: products.descriptionEn,
      basePriceInr: products.basePriceInr,
      giTagCertified: products.giTagCertified,
      giTagRegion: products.giTagRegion,
      exportReadinessScore: products.exportReadinessScore,
      shipToCountryCodes: products.shipToCountryCodes,
      bulkOnly: products.bulkOnly,
      publishedAt: products.publishedAt,
      orderCount: products.orderCount,
      viewCount: products.viewCount,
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
    .limit(hardLimit)
    .offset(offset);

  // Tier + ship-to are now part of the WHERE, so every returned row already
  // matches every filter.
  const filtered = rawRows;
  const totalCandidates = filtered.length;

  // Lexical relevance first — the mock embedder's order is semantically
  // meaningless, so keyword hits (title double-weighted) decide rank; the
  // embedding/ERS order survives as the tiebreak. No-op when nothing
  // matches lexically or the query is empty.
  const ranked = query.q
    ? rankByLexicalScore(filtered, query.q, (r) => ({
        title: r.titleEn,
        description: r.descriptionEn,
        region: r.giTagRegion,
        sellerName: sellerDisplayNameOrNull({
          businessName: r.sellerBusinessName,
          personalName: r.sellerName,
        }),
        location: [r.sellerCity, r.sellerState].filter(Boolean).join(" "),
      }))
    : filtered;

  // Re-sort if the buyer asked for something other than relevance / recent.
  const sorted = applySort(ranked, query);

  // Paginate. A keyword query slices the ranked pool in memory (the pool IS
  // the result set we can page); browse mode already sliced in SQL.
  const dbTotal = await totalPromise;
  const totalItems = query.q ? sorted.length : (dbTotal ?? sorted.length);
  const start = query.q ? (query.page - 1) * pageSize : 0;
  const visible = sorted.slice(start, start + pageSize);
  const hasMore = start + pageSize < totalItems;

  // Hydrate primary photos in one IN-query.
  const ids = visible.map((r) => r.id);
  const mediaRows =
    ids.length === 0
      ? []
      : await db
          .select({
            productId: productMedia.productId,
            storagePath: productMedia.storagePath,
            url: productMedia.url,
            alt: productMedia.alt,
          })
          .from(productMedia)
          .where(and(inArray(productMedia.productId, ids), eq(productMedia.isPrimary, true)))
          .orderBy(asc(productMedia.position));
  const primaryByProduct = new Map<string, { url: string; alt: string }>();
  for (const m of mediaRows) {
    if (!primaryByProduct.has(m.productId)) {
      primaryByProduct.set(m.productId, {
        url: m.url ?? productPhotoPublicUrl(m.storagePath),
        alt: m.alt ?? "",
      });
    }
  }

  const items: ProductCardItem[] = visible.map((r) => ({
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

  return { items, totalCandidates, hasMore, totalItems, appliedClaudeRerank: false };
}

async function buildOrderBy(query: SearchQuery) {
  // No q → browse mode pages straight off the DB, so the chosen sort MUST be
  // the SQL order (sorting a 24-row page in memory only re-ordered the 24
  // newest pieces — "price low to high" never reached the cheapest ones).
  if (!query.q) {
    return browseOrderBy(query.sort === "relevance" ? "recent" : query.sort);
  }
  // q + relevance → pgvector. Tiebreak with ERS so equally-close listings
  // surface the better-prepared one. We then re-sort in memory if the buyer
  // asked for something else, but we still want the *candidate pool* picked
  // by relevance so the rerank reasons over the right set.
  const embedding = await getEmbeddingProvider().embed(query.q);
  const literal = `[${embedding.join(",")}]`;
  return [
    sql`${products.searchEmbedding} <-> ${literal}::vector`,
    sql`${products.exportReadinessScore} DESC NULLS LAST`,
  ];
}

type SortableRow = {
  basePriceInr: number | null;
  exportReadinessScore: number | null;
  publishedAt: Date | null;
  orderCount: number;
  viewCount: number;
};

function applySort<R extends SortableRow>(rows: R[], query: SearchQuery): R[] {
  switch (query.sort) {
    case "price-asc":
      return [...rows].sort((a, b) => (a.basePriceInr ?? 0) - (b.basePriceInr ?? 0));
    case "price-desc":
      return [...rows].sort((a, b) => (b.basePriceInr ?? 0) - (a.basePriceInr ?? 0));
    case "ers":
      return [...rows].sort(
        (a, b) => (b.exportReadinessScore ?? -1) - (a.exportReadinessScore ?? -1),
      );
    case "popular":
      return [...rows].sort((a, b) => b.orderCount - a.orderCount || b.viewCount - a.viewCount);
    case "recent":
      return [...rows].sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      );
    default:
      // "relevance" — leave the pgvector + ERS-tiebreak order from the DB.
      return rows;
  }
}
