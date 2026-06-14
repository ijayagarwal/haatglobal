import "server-only";

/**
 * New-order seller notification — fired after an order commits.
 *
 * Per seller in the order (multi-seller carts get one each):
 *   • an in-app bell notification, and
 *   • an instant "you've got an order" email,
 * both linking to the seller's order-detail page. Fire-and-forget at the
 * call site: a notification/email write must never block (or roll back) a
 * buyer's confirmed order.
 *
 * Deduped on (orderNumber, sellerId) — the bell via dedupeKey, the email
 * via its idempotency key — so a createOrder retry on the same payment
 * intent can't double-send.
 */

import { eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { sellers, users } from "@/lib/db/schema";
import { sendSellerNewOrderEmail } from "@/lib/email/senders";
import { createNotification } from "@/lib/notifications/create";
import { captureException } from "@/lib/observability/capture";

export type NewOrderBundle = { sellerId: string; itemCount: number };

export async function notifyNewOrderToSellers(
  orderNumber: string,
  bundles: NewOrderBundle[],
): Promise<void> {
  if (bundles.length === 0) return;

  // Collapse to one entry per seller (defensive — bundles are already
  // per-seller) and index item counts.
  const itemCountBySeller = new Map<string, number>();
  for (const b of bundles) {
    itemCountBySeller.set(b.sellerId, (itemCountBySeller.get(b.sellerId) ?? 0) + b.itemCount);
  }
  const sellerIds = [...itemCountBySeller.keys()];

  // Seller → owning user (bell is user-scoped) + email + name for the mail.
  const rows = await db
    .select({
      sellerId: sellers.id,
      userId: sellers.userId,
      email: users.email,
      name: users.name,
      businessName: sellers.businessName,
    })
    .from(sellers)
    .innerJoin(users, eq(users.id, sellers.userId))
    .where(inArray(sellers.id, sellerIds));

  for (const row of rows) {
    const itemCount = itemCountBySeller.get(row.sellerId) ?? 1;

    if (row.userId) {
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

    if (row.email) {
      try {
        await sendSellerNewOrderEmail({
          to: row.email,
          sellerFirstName: row.name?.split(" ")[0] ?? row.businessName ?? null,
          sellerId: row.sellerId,
          orderNumber,
          itemCount,
        });
      } catch (err) {
        captureException(err, { tags: { area: "email", template: "seller-new-order" } });
      }
    }
  }
}
