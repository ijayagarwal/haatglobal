import "server-only";

/**
 * Browse filters → SQL. The one place the category page and search turn the
 * shared filter vocabulary (lib/buyer/browse-query.ts) into WHERE clauses,
 * so "Ready to ship" or "Made in Rajasthan" can never mean two different
 * things on two pages.
 */

import { and, asc, count, desc, eq, gte, inArray, lte, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { products, sellers } from "@/lib/db/schema";
import { indianStateBySlug, normalizeIndianState, stateSpellings } from "@/lib/geo/india-states";
import { priceBoundsInrMinor } from "./browse-price";
import type { BrowseFilters } from "./browse-query";

/**
 * sellers.state as the normaliser sees it: lowercase, trimmed, dots gone,
 * whitespace collapsed — so "Tamil  Nadu", "tamil nadu" and "T.N." meet.
 */
const normalizedSellerState = sql`regexp_replace(regexp_replace(lower(trim(${sellers.state})), '[.]', '', 'g'), '[[:space:]]+', ' ', 'g')`;

/**
 * A listing ships to `code` when its ship-to list contains it — or when it
 * has no list at all, which means "everywhere haat serves" (no seller flow
 * writes the list today, so treating NULL as "nowhere" emptied the filter).
 */
export function shipsToCondition(code: string): SQL {
  return sql`(${products.shipToCountryCodes} IS NULL OR cardinality(${products.shipToCountryCodes}) = 0 OR ${products.shipToCountryCodes} @> ARRAY[${code}]::text[])`;
}

/**
 * Ready to ship: not made to order, and actually in stock — a no-variant
 * listing with stock left (NULL = legacy listing, treated as in stock exactly
 * like the product page does), or any available variant with stock.
 */
const readyToShip = sql`(${products.madeToOrder} = false AND (
  EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = ${products.id} AND pv.available AND pv.stock > 0)
  OR (
    NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = ${products.id})
    AND (${products.stockQty} IS NULL OR ${products.stockQty} > 0)
  )
))`;

/** WHERE clauses for the filters. Expects `sellers` joined on products.seller_id. */
export function browseConditions(f: BrowseFilters): SQL[] {
  const out: SQL[] = [];
  if (f.giOnly) out.push(eq(products.giTagCertified, true));

  // How the buyer wants to buy.
  if (f.orderMode === "simple") out.push(eq(products.bulkOnly, false));
  if (f.orderMode === "bulk") out.push(eq(products.rfqEnabled, true));
  if (f.orderMode === "wholesale") out.push(eq(products.bulkOnly, true));
  if (f.moqMax !== null && (f.orderMode === "bulk" || f.orderMode === "wholesale")) {
    // No stated minimum = the seller takes any quantity.
    const moq = or(sql`${products.rfqMinQty} IS NULL`, lte(products.rfqMinQty, f.moqMax));
    if (moq) out.push(moq);
  }

  if (f.availability === "ready") out.push(readyToShip);
  if (f.availability === "made-to-order") out.push(eq(products.madeToOrder, true));

  const origin = indianStateBySlug(f.origin);
  if (origin) out.push(inArray(normalizedSellerState, stateSpellings(origin)));

  const { min, max } = priceBoundsInrMinor(f);
  if (min !== null) out.push(gte(products.basePriceInr, min));
  if (max !== null) out.push(lte(products.basePriceInr, max));

  if (f.tiers.length > 0) out.push(inArray(sellers.tier, f.tiers));
  if (f.shipTo) out.push(shipsToCondition(f.shipTo));
  return out;
}

export type BrowseSort = "recent" | "popular" | "price-asc" | "price-desc" | "ers" | "relevance";

/**
 * ORDER BY for a sort. Every order ends on the id so equal keys (two pieces
 * with the same price, a fresh catalogue where nothing has sold) page
 * deterministically — no piece shown twice or skipped between pages.
 */
export function browseOrderBy(sort: BrowseSort): SQL[] {
  switch (sort) {
    case "popular":
      return [
        desc(products.orderCount),
        desc(products.viewCount),
        sql`${products.publishedAt} DESC NULLS LAST`,
        asc(products.id),
      ];
    case "price-asc":
      return [sql`${products.basePriceInr} ASC NULLS LAST`, asc(products.id)];
    case "price-desc":
      return [sql`${products.basePriceInr} DESC NULLS LAST`, asc(products.id)];
    case "ers":
      // Unscored listings sort last — Postgres puts NULLs first on DESC.
      return [
        sql`${products.exportReadinessScore} DESC NULLS LAST`,
        sql`${products.publishedAt} DESC NULLS LAST`,
        asc(products.id),
      ];
    default:
      return [sql`${products.publishedAt} DESC NULLS LAST`, asc(products.id)];
  }
}

export type OriginOption = { slug: string; name: string; count: number };

/**
 * "Made in" options for a scope (e.g. one category's published listings):
 * the states that actually have pieces, busiest first. Free-text states
 * that don't match a known state are left out rather than shown misspelt.
 */
export async function loadOriginFacet(scope: SQL[]): Promise<OriginOption[]> {
  const rows = await db
    .select({ state: sellers.state, n: count() })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(...scope))
    .groupBy(sellers.state);
  const bySlug = new Map<string, OriginOption>();
  for (const r of rows) {
    const s = normalizeIndianState(r.state);
    if (!s) continue;
    const prev = bySlug.get(s.slug);
    bySlug.set(s.slug, { slug: s.slug, name: s.name, count: (prev?.count ?? 0) + Number(r.n) });
  }
  return Array.from(bySlug.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}
