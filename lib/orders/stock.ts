import "server-only";

/**
 * Stock mutation helpers shared by order creation, cancellation, and (later)
 * return-completion.
 *
 * The decrement lives inline in lib/orders/create.ts because it needs the
 * guarded "throw + roll back the whole order" semantics. THIS module owns the
 * inverse — restoring stock when an order is voided before the buyer keeps the
 * goods — plus the post-order low-stock notification fan-out.
 *
 * Unit convention: product_variants.stock + products.stock_qty are whole
 * units. Made-to-order and NULL-stock listings are uncapped and never touched.
 */

import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { orderItems, products, productVariants, sellers } from "@/lib/db/schema";
import { createNotification } from "@/lib/notifications/create";

/** Low-stock notification fires when remaining units fall to this or below. */
export const LOW_STOCK_THRESHOLD = 3;

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Add the order's quantities back to stock. Safe to run inside an existing
 * transaction (pass `tx`) or standalone. Made-to-order + NULL-stock lines are
 * skipped — they were never decremented.
 *
 * Caller is responsible for the idempotency guard: only invoke this once per
 * order, on the cancelled/voided transition (never on an already-cancelled
 * order), so quantities aren't added back twice.
 */
export async function restoreOrderStock(orderId: string, tx?: Tx): Promise<void> {
  const conn = tx ?? (await import("@/lib/db/client")).db;
  const items = await conn
    .select({
      productId: orderItems.productId,
      variantId: orderItems.variantId,
      qty: orderItems.qty,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  for (const item of items) {
    if (!item.productId) continue; // product hard-deleted (FK set null)
    if (item.variantId) {
      await conn
        .update(productVariants)
        .set({ stock: sql`${productVariants.stock} + ${item.qty}` })
        .where(eq(productVariants.id, item.variantId));
    } else {
      // Only finite-stock no-variant products were decremented.
      await conn
        .update(products)
        .set({ stockQty: sql`${products.stockQty} + ${item.qty}` })
        .where(and(eq(products.id, item.productId), isNotNull(products.stockQty)));
    }
  }
}

type OrderLine = {
  productId: string;
  variantId: string | null;
  qty: number;
  titleSnapshot: string;
};

/**
 * After an order commits + stock is decremented, notify sellers whose
 * stock fell to the low threshold or to zero. Fire-and-forget: never blocks
 * the buyer's confirmation. Deduped per (product|variant) so a flurry of
 * orders doesn't spam the bell with the same line.
 */
export async function notifyLowStockAfterOrder(lines: OrderLine[]): Promise<void> {
  const conn = (await import("@/lib/db/client")).db;

  for (const line of lines) {
    let remaining: number | null = null;
    let sellerId: string | null = null;

    if (line.variantId) {
      const [v] = await conn
        .select({ stock: productVariants.stock, sellerId: products.sellerId })
        .from(productVariants)
        .innerJoin(products, eq(products.id, productVariants.productId))
        .where(eq(productVariants.id, line.variantId))
        .limit(1);
      if (v) {
        remaining = v.stock;
        sellerId = v.sellerId;
      }
    } else {
      const [p] = await conn
        .select({
          stock: products.stockQty,
          sellerId: products.sellerId,
          madeToOrder: products.madeToOrder,
        })
        .from(products)
        .where(eq(products.id, line.productId))
        .limit(1);
      // Made-to-order + NULL stock are uncapped — nothing to warn about.
      if (p && !p.madeToOrder && p.stock !== null) {
        remaining = p.stock;
        sellerId = p.sellerId;
      }
    }

    if (remaining === null || sellerId === null || remaining > LOW_STOCK_THRESHOLD) continue;

    const [sellerUser] = await conn
      .select({ userId: sellers.userId })
      .from(sellers)
      .where(eq(sellers.id, sellerId))
      .limit(1);
    if (!sellerUser?.userId) continue;

    const soldOut = remaining <= 0;
    await createNotification({
      userId: sellerUser.userId,
      kind: "stock_low",
      title: soldOut
        ? `"${line.titleSnapshot}" is sold out`
        : `"${line.titleSnapshot}" is running low`,
      body: soldOut
        ? "Restock or mark it made-to-order so buyers can keep ordering."
        : `Only ${remaining} left. Top up stock before it sells out.`,
      href: "/seller/listings",
      // Dedupe on the line so repeated orders don't re-fire an unread warning.
      dedupeKey: `stock:${line.variantId ?? line.productId}`,
      payload: { remaining, soldOut },
    });
  }
}
