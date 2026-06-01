import "server-only";

/**
 * Customs docs orchestrator — Plan P4.C053.
 *
 * Public entry: `generateCustomsDocsForShipment(shipmentId)`. Loads the
 * shipment + order + items + seller, builds the canonical input,
 * generates the three PDFs in parallel, uploads each to Supabase
 * Storage, persists the canonical paths on the shipment row.
 *
 * Called from the mark-packed action after the carrier booking
 * succeeds. Failures are non-fatal to the parent flow — a shipment
 * with a label but no docs is still a working shipment, the seller
 * can re-trigger doc generation from the order detail page (and we
 * surface a clear "Generate docs" CTA when the paths are NULL).
 */

import { and, asc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orderItems, orders, products, sellers, shipments } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { generateCertificateOfOrigin } from "./certificate-of-origin";
import { generateCommercialInvoice } from "./commercial-invoice";
import { generatePackingList } from "./packing-list";
import { uploadOrderDoc } from "./store";
import type { CustomsDocInput } from "./types";

export type DocsResult =
  | {
      ok: true;
      commercialInvoicePath: string;
      packingListPath: string;
      certificateOfOriginPath: string;
    }
  | { ok: false; reason: "shipment_not_found" | "internal_error"; message: string };

export async function generateCustomsDocsForShipment(shipmentId: string): Promise<DocsResult> {
  const input = await buildInputFromShipment(shipmentId);
  if (!input.ok) return input;

  try {
    const [invoice, packing, coo] = await Promise.all([
      generateCommercialInvoice(input.value),
      generatePackingList(input.value),
      generateCertificateOfOrigin(input.value),
    ]);

    const [up1, up2, up3] = await Promise.all([
      uploadOrderDoc(input.value.orderNumber, invoice),
      uploadOrderDoc(input.value.orderNumber, packing),
      uploadOrderDoc(input.value.orderNumber, coo),
    ]);

    await db
      .update(shipments)
      .set({
        commercialInvoicePath: up1.path,
        packingListPath: up2.path,
        certificateOfOriginPath: up3.path,
      })
      .where(eq(shipments.id, shipmentId));

    log.info(
      { shipmentId, orderNumber: input.value.orderNumber },
      "customs docs generated + uploaded",
    );
    return {
      ok: true,
      commercialInvoicePath: up1.path,
      packingListPath: up2.path,
      certificateOfOriginPath: up3.path,
    };
  } catch (err) {
    captureException(err, { tags: { area: "docs", action: "generate" } });
    return {
      ok: false,
      reason: "internal_error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

async function buildInputFromShipment(
  shipmentId: string,
): Promise<
  | { ok: true; value: CustomsDocInput }
  | { ok: false; reason: "shipment_not_found"; message: string }
> {
  const [shipment] = await db
    .select({
      id: shipments.id,
      orderId: shipments.orderId,
      sellerId: shipments.sellerId,
      carrier: shipments.carrier,
      awb: shipments.awb,
      totalWeightG: shipments.totalWeightG,
      shippingMinor: shipments.shippingMinor,
    })
    .from(shipments)
    .where(eq(shipments.id, shipmentId))
    .limit(1);
  if (!shipment?.sellerId) {
    return { ok: false, reason: "shipment_not_found", message: "Shipment not found." };
  }

  const [order] = await db
    .select({
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      shipTo: orders.shipTo,
    })
    .from(orders)
    .where(eq(orders.id, shipment.orderId))
    .limit(1);
  if (!order) {
    return { ok: false, reason: "shipment_not_found", message: "Parent order not found." };
  }

  const [seller] = await db
    .select({
      businessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
      pincode: sellers.pincode,
      gstNumber: sellers.gstNumber,
      iecCode: sellers.iecCode,
    })
    .from(sellers)
    .where(eq(sellers.id, shipment.sellerId))
    .limit(1);
  if (!seller) {
    return { ok: false, reason: "shipment_not_found", message: "Seller record not found." };
  }

  const lines = await db
    .select({
      titleSnapshot: orderItems.titleSnapshot,
      qty: orderItems.qty,
      unitPriceInrMinor: orderItems.unitPriceInrMinor,
      hsCode: products.hsCode,
      weightG: products.weightG,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(
      and(eq(orderItems.orderId, shipment.orderId), eq(orderItems.sellerId, shipment.sellerId)),
    )
    .orderBy(asc(orderItems.id));

  const docLines = lines.map((l) => ({
    titleSnapshot: l.titleSnapshot,
    qty: l.qty,
    weightG: l.weightG ?? 0,
    hsCode: l.hsCode ?? "000000",
    unitPriceInrMinor: Number(l.unitPriceInrMinor),
  }));

  const subtotalInrMinor = docLines.reduce((s, l) => s + l.unitPriceInrMinor * l.qty, 0);

  return {
    ok: true,
    value: {
      orderNumber: order.orderNumber,
      placedAt: order.placedAt,
      shipTo: order.shipTo,
      shipFrom: {
        businessName: seller.businessName ?? "haat seller",
        city: seller.city ?? "—",
        state: seller.state ?? "—",
        pincode: seller.pincode ?? "—",
        country: "IN",
        gstNumber: seller.gstNumber,
        iecCode: seller.iecCode,
      },
      lines: docLines,
      totals: {
        subtotalInrMinor,
        // Shipping is in buyer currency on the order row; we don't
        // convert back to INR for the customs declaration. Per
        // §16.2 seller-side: the export INR ledger uses shipping=0
        // until we capture the carrier's INR-rated charge (BACKLOG).
        shippingInrMinor: 0,
        totalInrMinor: subtotalInrMinor,
      },
      shipment: {
        carrier: shipment.carrier,
        awb: shipment.awb,
        totalWeightG: shipment.totalWeightG,
      },
    },
  };
}
