/**
 * Inline handlers for queued jobs — Plan P4.C029.
 *
 * Each "process<JobKind>Inline" function takes a typed payload, reads
 * whatever it needs from the DB, and runs the work. Two callers share
 * this surface:
 *
 *   • `enqueueXxx` (lib/jobs/enqueue.ts) when JOBS_ENABLED=false —
 *     fires the handler in a fire-and-forget IIFE so the calling
 *     server action returns immediately.
 *   • Workers (lib/jobs/workers/*.ts) when JOBS_ENABLED=true — calls
 *     the same function inside BullMQ's retry/backoff machinery.
 *
 * The single source of truth means a behaviour change here ships to
 * both deployment modes at once. No code path forks.
 */

import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orderItems, orders } from "@/lib/db/schema";
import {
  sendOrderConfirmationEmail,
  sendOrderDeliveredEmail,
  sendOrderShippedEmail,
} from "@/lib/email/senders";
import { formatCurrency } from "@/lib/i18n/format";
import type { EmailSendJob } from "@/lib/jobs/queues-schema";

export async function processEmailSendInline(job: EmailSendJob): Promise<void> {
  switch (job.kind) {
    case "order_confirmation":
      await runOrderConfirmation(job.orderNumber);
      return;
    case "order_shipped":
      await runOrderShipped(job.orderNumber, job.shipmentId);
      return;
    case "order_delivered":
      await runOrderDelivered(job.orderNumber, job.shipmentId);
      return;
  }
}

async function runOrderConfirmation(orderNumber: string): Promise<void> {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) return;

  const items = await db
    .select({
      titleSnapshot: orderItems.titleSnapshot,
      variantLabelSnapshot: orderItems.variantLabelSnapshot,
      qty: orderItems.qty,
      lineSubtotalMinor: orderItems.lineSubtotalMinor,
      sellerId: orderItems.sellerId,
    })
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(orderItems.id));

  const lines = items.map((l) => ({
    titleSnapshot: l.titleSnapshot,
    variantLabelSnapshot: l.variantLabelSnapshot,
    qty: l.qty,
    unitFormatted: formatCurrency(Math.round(l.lineSubtotalMinor / l.qty), order.currency, {
      fromMinor: true,
    }),
    lineFormatted: formatCurrency(l.lineSubtotalMinor, order.currency, { fromMinor: true }),
  }));

  // Seller count = unique sellerId across the order's items.
  const sellerCount = new Set(items.map((i) => i.sellerId).filter(Boolean)).size;

  await sendOrderConfirmationEmail({
    to: order.buyerEmail,
    buyerFirstName: order.shipTo.fullName.split(/\s+/)[0] ?? null,
    orderNumber: order.orderNumber,
    lines,
    subtotalFormatted: formatCurrency(order.subtotalMinor, order.currency, { fromMinor: true }),
    shippingFormatted: formatCurrency(order.shippingMinor, order.currency, { fromMinor: true }),
    dutyFormatted:
      order.dutyMinor > 0
        ? formatCurrency(order.dutyMinor, order.currency, { fromMinor: true })
        : null,
    taxFormatted:
      order.taxMinor > 0
        ? formatCurrency(order.taxMinor, order.currency, { fromMinor: true })
        : null,
    totalFormatted: formatCurrency(order.totalMinor, order.currency, { fromMinor: true }),
    shipToCity: order.shipTo.city,
    shipToCountry: order.shipTo.country,
    sellerCount,
  });
}

/**
 * Shipped + Delivered email handlers — wired against the same
 * sendOrderShippedEmail / sendOrderDeliveredEmail senders Phase 3
 * shipped. The logistics webhook (P4.C046-050) enqueues these jobs
 * with the order + shipment ids; the loader pulls the rest. Today
 * neither is enqueued in production — the placeholder code below
 * keeps the worker complete + ready.
 */
async function runOrderShipped(orderNumber: string, shipmentId: string): Promise<void> {
  // Sender + email render exist (Phase 3). The logistics webhook
  // (P4.C046-050) enqueues this job after a shipment flips to
  // `shipped` — until that path lands, this handler is invokable
  // from admin tooling for manual resend.
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) return;
  await sendOrderShippedEmail({
    to: order.buyerEmail,
    buyerFirstName: order.shipTo.fullName.split(/\s+/)[0] ?? null,
    orderNumber,
    shipmentId,
    sellerName: "Your seller",
    carrier: "Carrier (TBD)",
    trackingNumber: null,
    etaWindowText: null,
  });
}

async function runOrderDelivered(orderNumber: string, shipmentId: string): Promise<void> {
  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) return;
  await sendOrderDeliveredEmail({
    to: order.buyerEmail,
    buyerFirstName: order.shipTo.fullName.split(/\s+/)[0] ?? null,
    orderNumber,
    shipmentId,
    sellerFirstName: "Your seller",
    bundleUsdEquivalent: null,
  });
}
