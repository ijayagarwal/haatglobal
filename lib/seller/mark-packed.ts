"use server";

/**
 * markShipmentPacked — Plan P4.C043.
 *
 * Server action the seller's order-detail page invokes when the bundle
 * is physically ready to ship. The action:
 *
 *   1. Authorises (this is one of the seller's shipments)
 *   2. Refuses if the shipment isn't pending_pack (idempotent: a retry
 *      of an already-packed shipment is a no-op, not an error)
 *   3. Calls the active logistics provider's bookShipment() — using
 *      the seller's pickup pincode + the buyer ship-to snapshot
 *   4. On success: updates the shipment row with awb + labelUrl +
 *      carrier, transitions status to 'packed', appends an event,
 *      stamps packedAt
 *   5. Fires the OrderShipped email (idempotent on shipmentId so
 *      retries / webhook races don't double-send)
 *   6. Records an audit entry
 *
 * The carrier resolution honours the LogisticsProvider seam: in
 * multi-carrier mode, the router picks the cheapest valid carrier at
 * book time (re-quote, not stored from rate time, so weight + value
 * snapshots are honest at pack time).
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, type ShipmentEvent, sellers, shipments, users } from "@/lib/db/schema";
import { generateCustomsDocsForShipment } from "@/lib/docs/customs-docs";
import { sendOrderShippedEmail } from "@/lib/email/senders";
import { getLogisticsProvider } from "@/lib/integrations/logistics";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { bookingErrorMessage, prettyCarrier } from "./mark-packed-pure";

export type MarkPackedState = {
  ok: boolean;
  message?: string;
};

export async function markShipmentPacked(
  shipmentId: string,
  _prev: MarkPackedState | undefined,
  _form: FormData,
): Promise<MarkPackedState> {
  const profile = await requireSeller(`/seller/orders`);

  const [seller] = await db
    .select({ id: sellers.id, pincode: sellers.pincode, city: sellers.city })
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
      sellerId: shipments.sellerId,
      status: shipments.status,
      carrier: shipments.carrier,
      awb: shipments.awb,
      labelUrl: shipments.labelUrl,
      totalWeightG: shipments.totalWeightG,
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
    // Idempotent: clicking twice doesn't re-book the carrier. Surface
    // the current state instead of erroring so the seller's mental
    // model stays simple ("I already marked this — that's the one").
    return { ok: true, message: `Already ${shipment.status.replace(/_/g, " ")}.` };
  }

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      buyerEmail: orders.buyerEmail,
      shipTo: orders.shipTo,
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

  // Aggregate declared value across the seller's lines on this order —
  // re-quoted from the source rows (not a stale stored value) so the
  // customs declaration is honest.
  const declaredValueInrMinor = await sumSellerLineInr(order.id, seller.id);

  // Book the shipment. The router resolves the carrier; in multi-mode
  // it fans out + picks cheapest at this moment.
  const provider = getLogisticsProvider();
  let booking: Awaited<ReturnType<typeof provider.bookShipment>>;
  try {
    booking = await provider.bookShipment({
      orderId: order.orderNumber,
      pickupPincode: seller.pincode ?? "000000",
      pickupCity: seller.city ?? "—",
      toCountry: order.shipTo.country,
      toCity: order.shipTo.city,
      toPostalCode: order.shipTo.postalCode,
      toFullName: order.shipTo.fullName,
      weightG: shipment.totalWeightG,
      declaredValueInrMinor,
      // Per-shipment HS code rolls up to the most restrictive line on
      // the bundle — the duty/customs paperwork module will own that
      // resolution later (BACKLOG). Until then, default.
      hsCode: "000000",
    });
  } catch (err) {
    captureException(err, { tags: { area: "seller", action: "mark-packed" } });
    return {
      ok: false,
      message: "Couldn't reach the carrier. We've logged it — try again in a minute.",
    };
  }

  if (!booking.ok) {
    log.warn(
      { shipmentId, orderNumber: order.orderNumber, reason: booking.reason },
      "carrier refused booking",
    );
    return {
      ok: false,
      message: bookingErrorMessage(booking.reason, booking.message),
    };
  }

  const now = new Date();
  const event: ShipmentEvent = { at: now.toISOString(), status: "packed" };
  // Mock carrier has no real label artifact — point the label at our own
  // printable packing slip instead of the provider's placeholder URL.
  // Real carriers keep their own label PDF.
  const labelUrl =
    booking.carrier === "mock" ? `/seller/shipping-label/${shipment.id}` : booking.labelUrl;
  await db
    .update(shipments)
    .set({
      status: "packed",
      carrier: booking.carrier,
      awb: booking.awb,
      labelUrl,
      packedAt: now,
      events: [...(shipment.events ?? []), event],
    })
    .where(eq(shipments.id, shipment.id));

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
    carrier: prettyCarrier(booking.carrier),
    trackingNumber: booking.awb,
    etaWindowText,
  }).catch((err) => {
    captureException(err, { tags: { area: "email", template: "order-shipped" } });
  });

  log.info(
    {
      shipmentId: shipment.id,
      orderNumber: order.orderNumber,
      carrier: booking.carrier,
      awb: booking.awb,
    },
    "shipment packed",
  );

  // Generate customs docs (commercial invoice + packing list + CoO).
  // Non-fatal: if doc generation hiccups, the seller still has a
  // booked shipment + working label — they can re-trigger from the
  // order detail page via the "Regenerate docs" CTA.
  generateCustomsDocsForShipment(shipment.id).catch((err) => {
    captureException(err, { tags: { area: "docs", action: "mark-packed" } });
  });

  revalidatePath(`/seller/orders/${order.orderNumber}`);
  revalidatePath("/seller/orders");
  return { ok: true, message: `Booked with ${prettyCarrier(booking.carrier)}.` };
}

async function sumSellerLineInr(orderId: string, sellerId: string): Promise<number> {
  // The on-order fields are in buyer currency; the seller-side ledger
  // ultimately settles in INR. For carrier paperwork we need an INR
  // declared value — order_items.unitPriceInrMinor × qty per line.
  const { orderItems } = await import("@/lib/db/schema");
  const { sql } = await import("drizzle-orm");
  const [row] = await db
    .select({
      totalInrMinor: sql<number>`COALESCE(SUM(${orderItems.unitPriceInrMinor} * ${orderItems.qty}), 0)::bigint`,
    })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, orderId), eq(orderItems.sellerId, sellerId)))
    .limit(1);
  return Number(row?.totalInrMinor ?? 0);
}
