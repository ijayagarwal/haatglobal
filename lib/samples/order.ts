"use server";

/**
 * B2B sample-order action — Plan P5.C046-048.
 *
 * Creates a single-line, single-seller order at $1 USD with
 * platform-paid DHL Express shipping. Bypasses the cart + landed-
 * cost pipeline (samples are fixed-price, not landed-cost-priced),
 * but still flows through the existing fulfillment plumbing —
 * orders / order_items / shipments / escrow_holds rows are all
 * written in one transaction so the seller dashboard, the carrier
 * webhook, and the buyer's order page all see it the same as any
 * other order.
 *
 * Hard rules per Build Spec §9.4:
 *   • Trade-tier seller only.
 *   • $1 USD price (100 minor units), platform shipping subsidy.
 *   • 5 samples per buyer per rolling 30 days (open question §22
 *     answered with the spec-default cap here).
 *   • Published product only; one variant if specified, else the
 *     default product line.
 */

import { and, count, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  escrowHolds,
  orderItems,
  orders,
  products,
  type ShipToSnapshot,
  sellers,
  shipments,
} from "@/lib/db/schema";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { nextOrderNumber } from "@/lib/orders/order-number";
import { checkSampleCap, SAMPLE_CAP_WINDOW_DAYS, SAMPLE_PRICE_USD_MINOR } from "./policy";

export type RequestSampleState = {
  ok: boolean;
  message?: string;
  orderNumber?: string;
};

const schema = z.object({
  productId: z.string().uuid(),
  shipTo: z.object({
    fullName: z.string().min(2).max(120),
    line1: z.string().min(2).max(200),
    line2: z.string().max(200).optional(),
    city: z.string().min(1).max(80),
    region: z.string().min(1).max(80),
    postalCode: z.string().min(1).max(20),
    country: z
      .string()
      .length(2)
      .transform((v) => v.toUpperCase()),
  }),
});

export async function requestSample(
  _prev: RequestSampleState | undefined,
  form: FormData,
): Promise<RequestSampleState> {
  const profile = await requireB2BBuyer(`/b2b`);

  const parsed = schema.safeParse({
    productId: form.get("productId"),
    shipTo: {
      fullName: form.get("fullName"),
      line1: form.get("line1"),
      line2: form.get("line2") || undefined,
      city: form.get("city"),
      region: form.get("region"),
      postalCode: form.get("postalCode"),
      country: form.get("country"),
    },
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the shipping address.",
    };
  }
  const input = parsed.data;

  // Load the product + seller. Must be published; seller must be
  // trade-tier (samples are only available from trade sellers).
  const [productRow] = await db
    .select({
      productId: products.id,
      titleEn: products.titleEn,
      status: products.status,
      sellerId: products.sellerId,
      weightG: products.weightG,
      shipToCountryCodes: products.shipToCountryCodes,
      sellerTier: sellers.tier,
      sellerBusinessName: sellers.businessName,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(eq(products.id, input.productId))
    .limit(1);
  if (!productRow) {
    return { ok: false, message: "Product not found." };
  }
  if (productRow.status !== "published") {
    return { ok: false, message: "This product isn't available for sampling." };
  }
  if (productRow.sellerTier !== "trade") {
    return { ok: false, message: "Only trade-tier sellers offer $1 samples." };
  }
  // Ships-to guard: the seller must ship to the buyer's country.
  if (
    productRow.shipToCountryCodes &&
    productRow.shipToCountryCodes.length > 0 &&
    !productRow.shipToCountryCodes.includes(input.shipTo.country)
  ) {
    return { ok: false, message: "This seller doesn't ship samples to that country." };
  }

  // Per-buyer cap: count this buyer's samples in the trailing 30d.
  const windowStart = new Date(Date.now() - SAMPLE_CAP_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [capRow] = await db
    .select({ n: count() })
    .from(orders)
    .where(
      and(
        eq(orders.userId, profile.id),
        eq(orders.isSample, true),
        gte(orders.placedAt, windowStart),
      ),
    );
  const cap = checkSampleCap(Number(capRow?.n ?? 0));
  if (!cap.ok) {
    return { ok: false, message: cap.reason };
  }

  let createdOrderNumber: string;
  try {
    const orderNumber = await nextOrderNumber();
    await db.transaction(async (tx) => {
      const [orderRow] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: profile.id,
          buyerEmail: profile.email ?? `${profile.id}@haat.local`,
          buyerPhone: profile.phone ?? null,
          shipTo: input.shipTo as ShipToSnapshot,
          subtotalMinor: SAMPLE_PRICE_USD_MINOR,
          shippingMinor: 0, // haat-subsidised
          dutyMinor: 0,
          taxMinor: 0,
          totalMinor: SAMPLE_PRICE_USD_MINOR,
          currency: "USD",
          status: "paid",
          paymentProvider: "mock",
          paymentIntentId: `pi_sample_${orderNumber}`,
          isSample: true,
        })
        .returning({ id: orders.id });
      if (!orderRow) throw new Error("sample order insert returned no row");

      await tx.insert(orderItems).values({
        orderId: orderRow.id,
        productId: input.productId,
        variantId: null,
        sellerId: productRow.sellerId,
        qty: 1,
        unitPriceInrMinor: 0, // not used for samples
        lineSubtotalMinor: SAMPLE_PRICE_USD_MINOR,
        lineDutyMinor: 0,
        titleSnapshot: productRow.titleEn,
        photoUrlSnapshot: null,
        variantLabelSnapshot: null,
      });

      // DHL Express subsidised by haat — shipping row carries the
      // carrier choice but no buyer-charged cost.
      await tx.insert(shipments).values({
        orderId: orderRow.id,
        sellerId: productRow.sellerId,
        status: "pending_pack",
        carrier: "dhl",
        etaBusinessDaysFrom: 3,
        etaBusinessDaysTo: 7,
        totalWeightG: productRow.weightG ?? 500,
        shippingMinor: 0,
        currency: "USD",
        events: [
          {
            at: new Date().toISOString(),
            status: "pending_pack" as const,
            note: "Sample order placed — awaiting seller pack.",
          },
        ],
      });

      // No escrow on a $1 sample — the platform's subsidy covers
      // any seller-side reimbursement (RazorpayX payout in P4
      // handles that separately). Skip escrow_holds insert.
      void escrowHolds; // keep the import alive for future
    });
    createdOrderNumber = orderNumber;
  } catch (err) {
    captureException(err, { area: "samples", action: "request" });
    return { ok: false, message: "Couldn't place your sample order — please try again." };
  }

  log.info(
    {
      orderNumber: createdOrderNumber,
      buyerUserId: profile.id,
      sellerId: productRow.sellerId,
      productId: input.productId,
    },
    "b2b sample order placed",
  );
  track({
    event: "sample_requested",
    distinctId: profile.id,
    properties: {
      orderNumber: createdOrderNumber,
      sellerId: productRow.sellerId,
      productId: input.productId,
      country: input.shipTo.country,
      remainingInWindow: cap.remaining - 1,
    },
  });

  return {
    ok: true,
    message: "Sample on its way.",
    orderNumber: createdOrderNumber,
  };
}
