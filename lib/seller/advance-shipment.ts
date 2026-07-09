"use server";

/**
 * Seller-driven shipment advance — the manual counterpart to the carrier
 * tracking webhook, for carriers where no webhook integration is live yet
 * (today: all of them — sellers book their own courier and enter tracking).
 *
 * The seller moves their own bundle forward: packed → shipped → delivered.
 * Each step feeds a canonical event into the same machinery a real webhook
 * would run — shippedAt / deliveredAt stamps, the 7-day escrow-release
 * schedule, the OrderDelivered email, tier recompute, and the parent-order
 * status roll-forward. No duplicated lifecycle logic. Events are keyed by
 * shipment id (not awb) so a tracking-ID collision can never move someone
 * else's bundle.
 *
 * When a carrier webhook integration goes live, its shipments should stop
 * showing these manual controls — the webhook is authoritative there.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, sellers, shipments } from "@/lib/db/schema";
import { captureException } from "@/lib/observability/capture";
import { applyCanonicalEventsByShipmentId } from "@/lib/shipments/webhook-handler";

export type AdvanceShipmentState = { ok: boolean; message?: string };

type AdvanceTarget = "shipped" | "delivered";

export async function advanceShipmentStatus(
  shipmentId: string,
  target: AdvanceTarget,
  _prev: AdvanceShipmentState | undefined,
  _form: FormData,
): Promise<AdvanceShipmentState> {
  const profile = await requireSeller("/seller/orders");

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) return { ok: false, message: "Finish your seller signup first." };

  const [shipment] = await db
    .select({
      id: shipments.id,
      orderId: shipments.orderId,
      status: shipments.status,
      awb: shipments.awb,
    })
    .from(shipments)
    .where(and(eq(shipments.id, shipmentId), eq(shipments.sellerId, seller.id)))
    .limit(1);
  if (!shipment) return { ok: false, message: "That shipment isn't yours." };

  if (!shipment.awb) {
    return { ok: false, message: "Enter the tracking ID and mark the bundle packed first." };
  }

  // Order the synthetic events so a packed→delivered jump still records the
  // intermediate 'shipped' (keeps the buyer timeline + shippedAt honest).
  const now = Date.now();
  const events =
    target === "delivered"
      ? [
          { at: new Date(now - 1000).toISOString(), status: "shipped" },
          { at: new Date(now).toISOString(), status: "delivered" },
        ]
      : [{ at: new Date(now).toISOString(), status: "shipped" }];

  try {
    const result = await applyCanonicalEventsByShipmentId(shipment.id, events);
    if (!result.ok) {
      return { ok: false, message: "Couldn't update the shipment — try again." };
    }
  } catch (err) {
    captureException(err, { tags: { area: "seller", action: "advance-shipment" } });
    return { ok: false, message: "Something went wrong — we've logged it." };
  }

  const [order] = await db
    .select({ orderNumber: orders.orderNumber })
    .from(orders)
    .where(eq(orders.id, shipment.orderId))
    .limit(1);
  if (order) {
    revalidatePath(`/seller/orders/${order.orderNumber}`);
  }
  revalidatePath("/seller/orders");

  return {
    ok: true,
    message: target === "delivered" ? "Marked delivered." : "Marked shipped.",
  };
}
