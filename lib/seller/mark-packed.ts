"use server";

/**
 * markShipmentPacked — Plan P4.C043, reworked for seller-entered tracking.
 *
 * Server action the seller's order-detail page invokes when the bundle is
 * physically ready to ship. The seller books their own courier and types
 * the tracking ID (AWB) from the receipt — the system no longer fabricates
 * one via the logistics provider. The action:
 *
 *   1. Authorises (this is one of the seller's shipments)
 *   2. Refuses if the shipment isn't pending_pack (idempotent: a retry
 *      of an already-packed shipment is a no-op, not an error)
 *   3. Validates the carrier choice + tracking ID, and refuses a
 *      tracking ID already in use on another shipment (the awb is the
 *      join key for inbound carrier webhooks — collisions would route
 *      updates to the wrong bundle)
 *   4. Updates the shipment row with carrier + awb, transitions status
 *      to 'packed', appends an event, stamps packedAt. The label link
 *      points at our own printable packing slip — the courier's label
 *      comes from the courier.
 *   5. Fires the OrderShipped email with the real tracking number
 *      (idempotent on shipmentId so retries don't double-send)
 *
 * Carrier-integrated booking (rate shop + label purchase) returns in a
 * later phase behind the LogisticsProvider seam; nothing here forecloses
 * that — the seam and webhook route are untouched.
 */

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, type ShipmentEvent, sellers, shipments, users } from "@/lib/db/schema";
import { generateCustomsDocsForShipment } from "@/lib/docs/customs-docs";
import { sendOrderShippedEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { isSellerCarrier, prettyCarrier, validateTrackingId } from "./mark-packed-pure";

export type MarkPackedState = {
  ok: boolean;
  message?: string;
};

/** Postgres unique_violation (23505), however the driver wraps it. */
function isUniqueViolation(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: string; cause?: { code?: string } };
  return e.code === "23505" || e.cause?.code === "23505";
}

export async function markShipmentPacked(
  shipmentId: string,
  _prev: MarkPackedState | undefined,
  form: FormData,
): Promise<MarkPackedState> {
  const profile = await requireSeller(`/seller/orders`);

  const carrierRaw = String(form.get("carrier") ?? "");
  if (!isSellerCarrier(carrierRaw)) {
    return { ok: false, message: "Pick the courier you handed the parcel to." };
  }
  const tracking = validateTrackingId(form.get("trackingNumber"));
  if (!tracking.ok) {
    return { ok: false, message: tracking.message };
  }

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return { ok: false, message: "Finish your seller signup before marking packed." };
  }

  const [shipment] = await db
    .select({
      id: shipments.id,
      orderId: shipments.orderId,
      status: shipments.status,
      etaFrom: shipments.etaBusinessDaysFrom,
      etaTo: shipments.etaBusinessDaysTo,
      events: shipments.events,
    })
    .from(shipments)
    .where(and(eq(shipments.id, shipmentId), eq(shipments.sellerId, seller.id)))
    .limit(1);
  if (!shipment) {
    return { ok: false, message: "That shipment isn't yours, or has been removed." };
  }

  if (shipment.status !== "pending_pack") {
    // Idempotent: clicking twice doesn't rewrite tracking. Surface the
    // current state instead of erroring so the seller's mental model
    // stays simple ("I already marked this — that's the one").
    return { ok: true, message: `Already ${shipment.status.replace(/_/g, " ")}.` };
  }

  // The awb + carrier pair is how inbound tracking webhooks find the row —
  // refuse a duplicate so updates can never land on someone else's bundle.
  const [collision] = await db
    .select({ id: shipments.id })
    .from(shipments)
    .where(
      and(
        eq(shipments.awb, tracking.awb),
        eq(shipments.carrier, carrierRaw),
        ne(shipments.id, shipment.id),
      ),
    )
    .limit(1);
  if (collision) {
    return {
      ok: false,
      message: "That tracking ID is already on another shipment — check the courier receipt.",
    };
  }

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      buyerEmail: orders.buyerEmail,
      userId: orders.userId,
    })
    .from(orders)
    .where(eq(orders.id, shipment.orderId))
    .limit(1);
  if (!order) {
    return { ok: false, message: "The parent order can't be found." };
  }

  // Buyer first name for the OrderShipped greeting (best effort).
  let buyerFirstName: string | null = null;
  if (order.userId) {
    const [u] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, order.userId))
      .limit(1);
    buyerFirstName = u?.name?.split(" ")[0] ?? null;
  }

  const now = new Date();
  const event: ShipmentEvent = { at: now.toISOString(), status: "packed" };
  try {
    await db
      .update(shipments)
      .set({
        status: "packed",
        carrier: carrierRaw,
        awb: tracking.awb,
        // Our printable packing slip — the courier's own label ships with
        // the courier's receipt, so this is the customs-friendly summary.
        labelUrl: `/seller/shipping-label/${shipment.id}`,
        packedAt: now,
        events: [...(shipment.events ?? []), event],
      })
      .where(eq(shipments.id, shipment.id));
  } catch (err) {
    // The partial unique index on (carrier, awb) is the race-proof version
    // of the SELECT check above — two simultaneous submissions with the
    // same pair land here instead of persisting a duplicate.
    if (isUniqueViolation(err)) {
      return {
        ok: false,
        message: "That tracking ID is already on another shipment — check the courier receipt.",
      };
    }
    throw err;
  }

  // Roll the parent order's high-level status forward.
  await db
    .update(orders)
    .set({ status: "processing" })
    .where(and(eq(orders.id, order.id), eq(orders.status, "paid")));

  // Fire-and-forget buyer email (idempotency key on shipmentId).
  const etaWindowText =
    shipment.etaFrom != null && shipment.etaTo != null
      ? `${shipment.etaFrom}–${shipment.etaTo} business days`
      : null;
  sendOrderShippedEmail({
    to: order.buyerEmail,
    buyerFirstName,
    orderNumber: order.orderNumber,
    shipmentId: shipment.id,
    sellerName: profile.name ?? "your seller",
    carrier: prettyCarrier(carrierRaw),
    trackingNumber: tracking.awb,
    etaWindowText,
  }).catch((err) => {
    captureException(err, { tags: { area: "email", template: "order-shipped" } });
  });

  log.info(
    {
      shipmentId: shipment.id,
      orderNumber: order.orderNumber,
      carrier: carrierRaw,
      awb: tracking.awb,
    },
    "shipment packed",
  );

  // Generate customs docs (commercial invoice + packing list + CoO) with
  // the real tracking number embedded. Non-fatal: if doc generation
  // hiccups the seller still has a packed shipment.
  generateCustomsDocsForShipment(shipment.id).catch((err) => {
    captureException(err, { tags: { area: "docs", action: "mark-packed" } });
  });

  revalidatePath(`/seller/orders/${order.orderNumber}`);
  revalidatePath("/seller/orders");
  return { ok: true, message: `Packed — tracking saved with ${prettyCarrier(carrierRaw)}.` };
}
