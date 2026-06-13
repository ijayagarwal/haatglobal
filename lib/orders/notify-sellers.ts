import "server-only";

/**
 * New-order seller notification — fired after an order commits.
 *
 * One bell notification per seller in the order (multi-seller carts get
 * one each), linking straight to the seller's order-detail page so they
 * can pack it. Fire-and-forget at the call site: a notification write
 * must never block (or roll back) a buyer's confirmed order.
 *
 * Deduped on (orderNumber, sellerId) so a createOrder retry on the same
 * payment intent can't double-notify.
 */

import { inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { sellers } from "@/lib/db/schema";
import { createNotification } from "@/lib/notifications/create";

export async function notifyNewOrderToSellers(
  orderNumber: string,
  sellerIds: string[],
): Promise<void> {
  const uniqueSellerIds = [...new Set(sellerIds)];
  if (uniqueSellerIds.length === 0) return;

  // Map seller rows → their owning user (notifications are user-scoped).
  const rows = await db
    .select({ sellerId: sellers.id, userId: sellers.userId })
    .from(sellers)
    .where(inArray(sellers.id, uniqueSellerIds));

  for (const row of rows) {
    if (!row.userId) continue;
    await createNotification({
      userId: row.userId,
      kind: "new_order",
      title: `New order ${orderNumber}`,
      body: "A buyer just ordered from your shop. Pack it within 48 hours to keep your on-time rate.",
      href: `/seller/orders/${orderNumber}`,
      dedupeKey: `new-order:${orderNumber}:${row.sellerId}`,
      payload: { orderNumber },
    });
  }
}
