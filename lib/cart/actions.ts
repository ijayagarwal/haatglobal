"use server";

/**
 * Cart server actions (P3.C013).
 *
 * The cart is primarily a client-side store (Zustand + localStorage,
 * `lib/cart/store.ts`). This action is the *availability check* that runs in
 * parallel on each add: it validates the requested productId + variantId
 * actually exist, are available, and still have stock. The client decides
 * what to optimistically show; the server is the truth, and returns a typed
 * result the caller can surface as a toast (or use to undo the add).
 *
 * Cross-device persistence of a signed-in buyer's cart is handled separately
 * by <CartSync> (lib/cart/sync.ts), which mirrors the whole cart to the
 * `carts` + `cart_items` tables on every change.
 */

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db/client";
import { products, productVariants } from "@/lib/db/schema";

const inputSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.number().int().min(1).max(99).default(1),
});

export type AddToCartResult =
  | { ok: true; quantity: number }
  | {
      ok: false;
      reason: "invalid" | "unavailable" | "out_of_stock" | "needs_variant" | "bulk_only";
    };

export async function addToCart(input: unknown): Promise<AddToCartResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { productId, variantId, quantity } = parsed.data;

  // 1. Product must exist + be published.
  const [product] = await db
    .select({
      id: products.id,
      status: products.status,
      stockQty: products.stockQty,
      madeToOrder: products.madeToOrder,
      bulkOnly: products.bulkOnly,
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product || product.status !== "published") {
    return { ok: false, reason: "unavailable" };
  }

  // Wholesale-only listings never enter a retail cart — the buyer must go
  // through the RFQ flow. This is the server-side backstop; the UI already
  // hides add-to-cart for these, but a stale client must not slip past it.
  if (product.bulkOnly) {
    return { ok: false, reason: "bulk_only" };
  }

  // 2. Variant — required iff the product has any variants.
  const productVariantList = await db
    .select({
      id: productVariants.id,
      stock: productVariants.stock,
      available: productVariants.available,
    })
    .from(productVariants)
    .where(eq(productVariants.productId, productId));

  if (productVariantList.length > 0) {
    if (!variantId) return { ok: false, reason: "needs_variant" };
    const v = productVariantList.find((row) => row.id === variantId);
    if (!v) return { ok: false, reason: "unavailable" };
    if (!v.available) return { ok: false, reason: "unavailable" };
    if (v.stock < quantity) return { ok: false, reason: "out_of_stock" };
  } else if (!product.madeToOrder && product.stockQty !== null && product.stockQty < quantity) {
    // No-variant product with finite stock — same hard gate the variants
    // get. NULL stockQty (legacy listings published before the inventory
    // column landed) stays purchasable; made-to-order is never stock-capped.
    return { ok: false, reason: "out_of_stock" };
  }

  return { ok: true, quantity };
}
