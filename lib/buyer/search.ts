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
 *   3. Filter in memory by GI / price band / tier / ship-to. Small N at
 *      MVP keeps this simple; when the catalogue grows we lift the easy
 *      ones (gi, price) back into the WHERE clause.
 *   4. Re-sort if the buyer chose anything other than `relevance`.
 *      `recent` falls back to publishedAt DESC for empty-query state.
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

import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { ProductCardItem } from "@/components/buyer/product/ProductCard";
import { getEmbeddingProvider } from "@/lib/ai/embeddings/index";
import { db } from "@/lib/db/client";
import { productMedia, products, sellers, users } from "@/lib/db/schema";
import { productPhotoPublicUrl } from "@/lib/storage/products";
import { rankByLexicalScore } from "./search-lexical";
import type { SearchQuery } from "./search-query";

export type SearchPage = {
  items: ProductCardItem[];
  totalCandidates: number;
  hasMore: boolean;
  appliedClaudeRerank: false;
};

const CANDIDATE_LIMIT = 100;

export async function runSearch(query: SearchQuery, pageSize: number): Promise<SearchPage> {
  const conditions = [eq(products.status, "published")];
  if (query.giOnly) conditions.push(eq(products.giTagCertified, true));
  if (query.orderMode === "bulk") {
    conditions.push(eq(products.rfqEnabled, true));
  } else if (query.orderMode === "simple") {
    conditions.push(eq(products.bulkOnly, false));
  }
  if (query.priceMinInr !== null) {
    conditions.push(gte(products.basePriceInr, query.priceMinInr * 100));
  }
  if (query.priceMaxInr !== null) {
    conditions.push(lte(products.basePriceInr, query.priceMaxInr * 100));
  }

  // Sort + pgvector branch.
  const orderBy = await buildOrderBy(query);

  // For pgvector queries we ask for the candidate pool + 1 row of "is
  // there a next page". When there's no q at all we just paginate by
  // publishedAt directly so we don't pay the candidate-pool fee.
  const hardLimit = query.q ? CANDIDATE_LIMIT : pageSize + 1;
  const offset = query.q ? 0 : (query.page - 1) * pageSize;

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

  // In-memory tier + ship-to filter (small N at MVP — see top of file).
  const filtered = rawRows.filter((r) => {
    if (query.tiers.length > 0 && !query.tiers.includes(r.sellerTier)) return false;
    if (query.shipTo && !(r.shipToCountryCodes ?? []).includes(query.shipTo)) return false;
    return true;
  });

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
        sellerName: r.sellerName ?? r.sellerBusinessName,
        location: [r.sellerCity, r.sellerState].filter(Boolean).join(" "),
      }))
    : filtered;

  // Re-sort if the buyer asked for something other than relevance / recent.
  const sorted = applySort(ranked, query);

  // Paginate.
  const start = query.q ? (query.page - 1) * pageSize : 0;
  const window = sorted.slice(start, start + pageSize + 1);
  const hasMore = window.length > pageSize;
  const visible = hasMore ? window.slice(0, pageSize) : window;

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
    sellerName: r.sellerName ?? r.sellerBusinessName ?? "Artisan",
    sellerLocation:
      r.sellerCity && r.sellerState
        ? `${r.sellerCity}, ${r.sellerState}`
        : (r.sellerCity ?? r.sellerState ?? null),
    primaryPhoto: primaryByProduct.get(r.id) ?? null,
    bulkOnly: r.bulkOnly,
  }));

  return { items, totalCandidates, hasMore, appliedClaudeRerank: false };
}

async function buildOrderBy(query: SearchQuery) {
  // No q → calendar order. Lets /search double as "newest first" browse.
  if (!query.q) {
    return [desc(products.publishedAt)];
  }
  // q + relevance → pgvector. Tiebreak with ERS so equally-close listings
  // surface the better-prepared one. We then re-sort in memory if the buyer
  // asked for something else, but we still want the *candidate pool* picked
  // by relevance so the rerank reasons over the right set.
  const embedding = await getEmbeddingProvider().embed(query.q);
  const literal = `[${embedding.join(",")}]`;
  return [
    sql`${products.searchEmbedding} <-> ${literal}::vector`,
    desc(products.exportReadinessScore),
  ];
}

type SortableRow = {
  basePriceInr: number | null;
  exportReadinessScore: number | null;
  publishedAt: Date | null;
};

function applySort<R extends SortableRow>(rows: R[], query: SearchQuery): R[] {
  switch (query.sort) {
    case "price-asc":
      return [...rows].sort((a, b) => (a.basePriceInr ?? 0) - (b.basePriceInr ?? 0));
    case "price-desc":
      return [...rows].sort((a, b) => (b.basePriceInr ?? 0) - (a.basePriceInr ?? 0));
    case "ers":
      return [...rows].sort(
        (a, b) => (b.exportReadinessScore ?? 0) - (a.exportReadinessScore ?? 0),
      );
    case "recent":
      return [...rows].sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      );
    default:
      // "relevance" — leave the pgvector + ERS-tiebreak order from the DB.
      return rows;
  }
}
