"use server";

/**
 * Seller-driven shipment advance — the manual counterpart to the carrier
 * tracking webhook, for the mock/test logistics mode where no real carrier
 * is posting status updates.
 *
 * The seller moves their own bundle forward: packed → shipped → delivered.
 * Each step feeds a synthetic tracking event into applyTrackingEvents, so
 * the EXACT same machinery runs as a real webhook would — shippedAt /
 * deliveredAt stamps, the 7-day escrow-release schedule, the OrderDelivered
 * email, tier recompute, and the parent-order status roll-forward. No
 * duplicated lifecycle logic.
 *
 * Gated to the mock carrier: real carriers advance via their own webhook,
 * which is authoritative — a seller can't hand-spoof a real shipment's
 * delivery (and thus its escrow clock).
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, sellers, shipments } from "@/lib/db/schema";
import type { CarrierName } from "@/lib/integrations/logistics/types";
import { captureException } from "@/lib/observability/capture";
import { applyTrackingEvents } from "@/lib/shipments/webhook-handler";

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
      carrier: shipments.carrier,
      awb: shipments.awb,
    })
    .from(shipments)
    .where(and(eq(shipments.id, shipmentId), eq(shipments.sellerId, seller.id)))
    .limit(1);
  if (!shipment) return { ok: false, message: "That shipment isn't yours." };

  if (shipment.carrier !== "mock") {
    // Real carriers report their own status — manual advance would fight
    // the authoritative webhook.
    return {
      ok: false,
      message: "This carrier updates tracking automatically — no manual step needed.",
    };
  }
  if (!shipment.awb) {
    return { ok: false, message: "Mark the bundle packed first." };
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
    const result = await applyTrackingEvents({
      carrier: shipment.carrier as CarrierName,
      awb: shipment.awb,
      events,
    });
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
