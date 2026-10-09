import "server-only";

/**
 * Seller unit prices for a set of cart lines — server-only.
 *
 * The cart view the browser receives carries buyer list prices only; what
 * each seller is paid stays on the server (it would otherwise publish haat's
 * margin on every product in every cart response). createOrder calls this to
 * snapshot the seller's price onto each order line at the moment of sale.
 */

import { inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { products, productVariants } from "@/lib/db/schema";
import { effectiveSellerPrice } from "@/lib/pricing/markup";

/** Line key — matches the cart's `${productId}:${variantId ?? ""}`. */
export function sellerPriceKey(productId: string, variantId?: string | null): string {
  return `${productId}:${variantId ?? ""}`;
}

export async function loadSellerUnitPrices(
  lines: Array<{ productId: string; variantId?: string | null }>,
): Promise<Map<string, number>> {
  const productIds = Array.from(new Set(lines.map((l) => l.productId)));
  const variantIds = Array.from(
    new Set(lines.map((l) => l.variantId).filter((v): v is string => Boolean(v))),
  );
  if (productIds.length === 0) return new Map();

  const [productRows, variantRows] = await Promise.all([
    db
      .select({
        id: products.id,
        sellerPriceInr: products.sellerPriceInr,
        basePriceInr: products.basePriceInr,
      })
      .from(products)
      .where(inArray(products.id, productIds)),
    variantIds.length === 0
      ? Promise.resolve([])
      : db
          .select({
            id: productVariants.id,
            sellerPriceDeltaInr: productVariants.sellerPriceDeltaInr,
            priceDeltaInr: productVariants.priceDeltaInr,
          })
          .from(productVariants)
          .where(inArray(productVariants.id, variantIds)),
  ]);

  const productById = new Map(productRows.map((p) => [p.id, p]));
  const variantById = new Map(variantRows.map((v) => [v.id, v]));
  const out = new Map<string, number>();
  for (const l of lines) {
    const p = productById.get(l.productId);
    if (!p) continue;
    const base = effectiveSellerPrice(p.sellerPriceInr, p.basePriceInr) ?? 0;
    const v = l.variantId ? variantById.get(l.variantId) : undefined;
    const delta = v ? (effectiveSellerPrice(v.sellerPriceDeltaInr, v.priceDeltaInr) ?? 0) : 0;
    out.set(sellerPriceKey(l.productId, l.variantId), base + delta);
  }
  return out;
}
