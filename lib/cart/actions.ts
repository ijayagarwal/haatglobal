"use server";

/**
 * Cart server actions (P3.C013).
 *
 * The cart is primarily a client-side store (Zustand + localStorage,
 * `lib/cart/store.ts`) so anonymous buyers can shop without friction. This
 * module is the *server companion* that runs in parallel on each add:
 *
 *   • Validates the requested productId + variantId actually exist + are
 *     available + still have stock. The client decides what to optimistically
 *     show; the server is the truth.
 *   • Mirrors the line into the signed-in buyer's server cart (`carts` +
 *     `cart_items`) so it follows them across devices. Anonymous adds skip
 *     this step — their cart only lives in localStorage until login. The
 *     login-merge happens in P3.C041.
 *
 * Fire-and-forget pattern: `BuyActions` adds to the Zustand store immediately
 * (snappy UX) and runs this server action in parallel. On failure, the
 * action returns a typed result the caller can surface as a toast — without
 * undoing the client-side add. If it's a hard "no longer available" case,
 * the caller can call `useCart().remove()`.
 *
 * Why not a unique-index ON CONFLICT for the cart_items upsert? Postgres
 * treats multiple NULL `variantId` values as distinct in a unique index, so
 * the existing `cart_items_line_idx` doesn't catch the "same product, no
 * variant" case. We do an explicit "find then update or insert" instead.
 * (The right fix is a partial unique index; tracked in BACKLOG.)
 */

import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getProfile } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { cartItems, carts, products, productVariants } from "@/lib/db/schema";
import { captureException } from "@/lib/observability/capture";

const inputSchema = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().optional(),
  quantity: z.number().int().min(1).max(99).default(1),
});

export type AddToCartResult =
  | { ok: true; quantity: number }
  | { ok: false; reason: "invalid" | "unavailable" | "out_of_stock" | "needs_variant" };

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
    })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product || product.status !== "published") {
    return { ok: false, reason: "unavailable" };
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

  // 3. Mirror into the signed-in buyer's server cart. Anonymous → skip.
  const profile = await getProfile();
  if (profile) {
    try {
      await mirrorToServerCart(profile.id, productId, variantId ?? null, quantity);
    } catch (err) {
      // Server mirror is best-effort; the client cart still reflects the
      // add. Capture for diagnosis without surfacing to the buyer.
      captureException(err, {
        tags: { area: "cart", action: "mirrorToServerCart" },
        extra: { userId: profile.id, productId, variantId },
      });
    }
  }

  return { ok: true, quantity };
}

async function mirrorToServerCart(
  userId: string,
  productId: string,
  variantId: string | null,
  quantity: number,
): Promise<void> {
  // Ensure the user's cart row exists. carts.user_id is UNIQUE so this is
  // safe under contention via onConflictDoNothing.
  const [cart] = await db
    .insert(carts)
    .values({ userId })
    .onConflictDoNothing({ target: carts.userId })
    .returning({ id: carts.id });

  const cartId =
    cart?.id ??
    (await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).limit(1))[0]?.id;
  if (!cartId) throw new Error("cart row missing after upsert");

  // Find the existing line. Manual lookup because NULL variantId is treated
  // as distinct under the existing unique index (preexisting; tracked in
  // BACKLOG as a partial-unique-index fix).
  const variantCond = variantId ? eq(cartItems.variantId, variantId) : isNull(cartItems.variantId);
  const [existing] = await db
    .select({ id: cartItems.id, quantity: cartItems.quantity })
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cartId), eq(cartItems.productId, productId), variantCond))
    .limit(1);

  if (existing) {
    await db
      .update(cartItems)
      .set({ quantity: existing.quantity + quantity })
      .where(eq(cartItems.id, existing.id));
  } else {
    await db.insert(cartItems).values({
      cartId,
      productId,
      variantId: variantId ?? undefined,
      quantity,
    });
  }
}
