/**
 * Server-side handler that consumes a parsed logistics webhook
 * payload + folds it into the shipments row + adjacent state.
 * Plan P4.C046-048.
 *
 * Lifecycle this handles:
 *   • Append every event to shipments.events (audit trail).
 *   • Advance shipments.status by the most-progressed canonical
 *     event in the batch (out-of-order events don't regress).
 *   • On 'shipped' → stamp shipped_at.
 *   • On 'delivered' → stamp delivered_at, schedule the 7-day
 *     escrow release, fire the OrderDelivered email.
 *   • Roll the parent order's status forward if every shipment on
 *     the order has reached the same milestone (shipped → shipped,
 *     delivered → delivered).
 *
 * Idempotency: events are upserted by `at + status` pair — repeated
 * webhook deliveries don't duplicate the audit trail. The state-
 * machine advances are themselves idempotent (delivered → delivered
 * is a no-op).
 */

import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orders, type ShipmentEvent, sellers, shipments, users } from "@/lib/db/schema";
import { sendOrderDeliveredEmail } from "@/lib/email/senders";
import { scheduleEscrowReleaseOnDelivery } from "@/lib/escrow/release-schedule";
import type { CarrierName } from "@/lib/integrations/logistics/types";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { recomputeAndApplyTier } from "@/lib/seller/tier-apply";
import {
  asCanonicalStatus,
  type CanonicalShipmentStatus,
  normaliseCarrierStatus,
  shouldAdvanceStatus,
  type TrackingEvent,
} from "./tracking-events";

export type ApplyResult =
  | { ok: true; shipmentId: string; finalStatus: string; advanced: boolean }
  | { ok: false; reason: "not_found" | "internal_error"; message: string };

type ShipmentRow = {
  id: string;
  orderId: string;
  sellerId: string | null;
  status: string;
  events: ShipmentEvent[] | null;
  deliveredAt: Date | null;
};

const SHIPMENT_COLUMNS = {
  id: shipments.id,
  orderId: shipments.orderId,
  sellerId: shipments.sellerId,
  status: shipments.status,
  events: shipments.events,
  deliveredAt: shipments.deliveredAt,
};

export async function applyTrackingEvents(input: {
  carrier: CarrierName;
  awb: string;
  events: TrackingEvent[];
}): Promise<ApplyResult> {
  const [shipment] = await db
    .select(SHIPMENT_COLUMNS)
    .from(shipments)
    .where(and(eq(shipments.awb, input.awb), eq(shipments.carrier, input.carrier)))
    .limit(1);
  if (!shipment) {
    return {
      ok: false,
      reason: "not_found",
      message: `No shipment with awb=${input.awb} for carrier=${input.carrier}.`,
    };
  }

  // Pair every incoming event with its canonical status (or null).
  const canonicals = input.events.map((e) => ({
    raw: e,
    canonical: normaliseCarrierStatus(input.carrier, e.status),
  }));

  return applyCanonicalEvents(shipment, canonicals, {
    carrier: input.carrier,
    awb: input.awb,
  });
}

/**
 * Same lifecycle as applyTrackingEvents, but keyed by shipment id with
 * events already in canonical form. This is the seller-driven manual
 * path (mark shipped / mark delivered): no carrier code translation, no
 * awb lookup — the row is addressed directly, so a tracking-ID collision
 * across carriers can never move the wrong shipment.
 */
export async function applyCanonicalEventsByShipmentId(
  shipmentId: string,
  events: TrackingEvent[],
): Promise<ApplyResult> {
  const [shipment] = await db
    .select(SHIPMENT_COLUMNS)
    .from(shipments)
    .where(eq(shipments.id, shipmentId))
    .limit(1);
  if (!shipment) {
    return { ok: false, reason: "not_found", message: `No shipment ${shipmentId}.` };
  }

  const canonicals = events.map((e) => ({
    raw: e,
    canonical: asCanonicalStatus(e.status),
  }));

  return applyCanonicalEvents(shipment, canonicals, { shipmentId });
}

async function applyCanonicalEvents(
  shipment: ShipmentRow,
  canonicals: Array<{ raw: TrackingEvent; canonical: CanonicalShipmentStatus | null }>,
  logCtx: Record<string, string>,
): Promise<ApplyResult> {
  const existingKeys = new Set((shipment.events ?? []).map((e) => `${e.at}|${e.status}`));

  // Decide the most-progressed status the batch implies. The state-
  // machine in shouldAdvanceStatus enforces no-regression.
  let nextStatus = shipment.status as CanonicalShipmentStatus | "pending_pack";
  for (const c of canonicals) {
    if (!c.canonical) continue;
    if (shouldAdvanceStatus(nextStatus, c.canonical)) {
      nextStatus = c.canonical;
    }
  }
  const advanced = nextStatus !== shipment.status;

  // Append + dedupe events. Carriers can label the same event with
  // multiple raw statuses (e.g. AR + DP for hub stops); we keep them
  // all in the audit trail because the buyer-facing timeline mines
  // them for note + location detail.
  const newEvents: ShipmentEvent[] = [];
  for (const c of canonicals) {
    const key = `${c.raw.at}|${c.raw.status}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    newEvents.push({
      at: c.raw.at,
      // Canonical event status when the carrier code maps cleanly;
      // fall back to raw for forward-compat with new carrier codes.
      // Cast at the type boundary — ShipmentEvent's union covers the
      // canonical set; an unknown raw string is the calculated risk.
      status: (c.canonical ?? c.raw.status) as ShipmentEvent["status"],
      note: c.raw.note,
    });
  }

  const updates: Partial<typeof shipments.$inferInsert> = {};
  if (advanced) updates.status = nextStatus as ShipmentEvent["status"];
  if (newEvents.length > 0) updates.events = [...(shipment.events ?? []), ...newEvents];

  if (advanced && nextStatus === "shipped") updates.shippedAt = new Date();
  let deliveredNow: Date | null = null;
  if (advanced && nextStatus === "delivered" && !shipment.deliveredAt) {
    deliveredNow = new Date();
    updates.deliveredAt = deliveredNow;
  }

  if (Object.keys(updates).length === 0) {
    // Duplicate webhook delivery; no state change.
    return {
      ok: true,
      shipmentId: shipment.id,
      finalStatus: shipment.status,
      advanced: false,
    };
  }

  try {
    await db.update(shipments).set(updates).where(eq(shipments.id, shipment.id));

    // Side effects on delivered. We do these AFTER the shipments row
    // update so any failure here doesn't roll back the state advance —
    // a failed email is logged + retried elsewhere, not a deal-breaker.
    if (deliveredNow && shipment.sellerId) {
      await onDelivered({
        orderId: shipment.orderId,
        sellerId: shipment.sellerId,
        shipmentId: shipment.id,
        deliveredAt: deliveredNow,
      });
    }

    // Roll the parent order forward when every shipment has reached
    // the same milestone (shipped → all shipped; delivered → all
    // delivered). Cheap because the index on shipments.order_id is hit.
    await maybeAdvanceOrderStatus(shipment.orderId);

    log.info(
      {
        shipmentId: shipment.id,
        ...logCtx,
        finalStatus: nextStatus,
        appended: newEvents.length,
      },
      "tracking events applied",
    );

    return {
      ok: true,
      shipmentId: shipment.id,
      finalStatus: nextStatus,
      advanced,
    };
  } catch (err) {
    captureException(err, {
      tags: { area: "webhook", provider: "logistics" },
      extra: { shipmentId: shipment.id, ...logCtx },
    });
    return {
      ok: false,
      reason: "internal_error",
      message: "Failed to persist tracking events.",
    };
  }
}

async function onDelivered(input: {
  orderId: string;
  sellerId: string;
  shipmentId: string;
  deliveredAt: Date;
}): Promise<void> {
  // Schedule the 7-day escrow release (idempotent — first delivery
  // wins per scheduleEscrowReleaseOnDelivery's WHERE clause).
  const scheduled = await scheduleEscrowReleaseOnDelivery({
    orderId: input.orderId,
    sellerId: input.sellerId,
    deliveredAt: input.deliveredAt,
  });
  if (scheduled === 0) {
    log.info(
      { orderId: input.orderId, sellerId: input.sellerId },
      "escrow release already scheduled (or hold not held) — no-op",
    );
  }

  // Tier rollup recompute + evaluation (P5.C011). The seller just
  // earned another delivered order; let the tier engine consider
  // a promotion or clear a pending demotion warning.
  recomputeAndApplyTier(input.sellerId).catch((err) => {
    captureException(err, {
      tags: { area: "tier", trigger: "shipment-delivered" },
      extra: { sellerId: input.sellerId },
    });
  });

  // Buyer review-prompt email — bundleUsdEquivalent computation is
  // BACKLOG (needs the bundle's USD-equivalent at order time, which
  // requires the FX snapshot — passable as null for now and the
  // template handles it).
  const [order] = await db
    .select({
      orderNumber: orders.orderNumber,
      buyerEmail: orders.buyerEmail,
      userId: orders.userId,
    })
    .from(orders)
    .where(eq(orders.id, input.orderId))
    .limit(1);
  if (!order) return;

  let buyerFirstName: string | null = null;
  if (order.userId) {
    const [u] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, order.userId))
      .limit(1);
    buyerFirstName = u?.name?.split(" ")[0] ?? null;
  }

  let sellerFirstName = "your seller";
  const [sellerRow] = await db
    .select({ userId: sellers.userId, businessName: sellers.businessName })
    .from(sellers)
    .where(eq(sellers.id, input.sellerId))
    .limit(1);
  if (sellerRow?.userId) {
    const [sellerUser] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, sellerRow.userId))
      .limit(1);
    sellerFirstName = sellerUser?.name?.split(" ")[0] ?? sellerRow.businessName ?? "your seller";
  }

  sendOrderDeliveredEmail({
    to: order.buyerEmail,
    buyerFirstName,
    orderNumber: order.orderNumber,
    shipmentId: input.shipmentId,
    sellerFirstName,
    bundleUsdEquivalent: null,
  }).catch((err) => {
    captureException(err, { tags: { area: "email", template: "order-delivered" } });
  });
}

/**
 * If every shipment on the order has reached the same end-state,
 * roll the parent order's high-level status forward. Cheap: the
 * order has 1-3 shipments at most.
 */
async function maybeAdvanceOrderStatus(orderId: string): Promise<void> {
  const allShipments = await db
    .select({ status: shipments.status })
    .from(shipments)
    .where(eq(shipments.orderId, orderId));

  if (allShipments.length === 0) return;

  const allDelivered = allShipments.every((s) => s.status === "delivered");
  const allShippedOrFurther = allShipments.every(
    (s) =>
      s.status === "shipped" ||
      s.status === "in_transit" ||
      s.status === "out_for_delivery" ||
      s.status === "delivered",
  );

  if (allDelivered) {
    await db
      .update(orders)
      .set({ status: "delivered" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "shipped")));
    // Also handle the case where order is at 'processing' (some
    // shipments were never set to 'shipped' on the order row).
    await db
      .update(orders)
      .set({ status: "delivered" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "processing")));
  } else if (allShippedOrFurther) {
    await db
      .update(orders)
      .set({ status: "shipped" })
      .where(and(eq(orders.id, orderId), eq(orders.status, "processing")));
  }
}
