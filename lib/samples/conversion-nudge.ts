import "server-only";

/**
 * Sample conversion-nudge sweep — Plan P5.C049.
 *
 * Hourly cron walks every delivered sample order and decides
 * whether a 7-day or 14-day nudge is due. Each milestone fires
 * exactly once per order:
 *   • idempotency at the email-sender layer (Resend key)
 *   • belt-and-braces guard at the DB: orders.sampleNudgesSent
 *     accumulates the milestones already fired so the dev/mock
 *     email path doesn't re-send hourly
 *
 * Suppression: if the buyer has already placed a non-sample order
 * from the same seller, the conversion already happened — skip
 * both nudges. The query is bounded; we only inspect orders
 * delivered in the last 30 days so the sweep stays cheap.
 */

import { and, eq, gte, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orderItems, orders, products, sellers, shipments, users } from "@/lib/db/schema";
import { sendSampleConversionNudgeEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { dueNudge, type SampleNudgeMilestone } from "./policy";

type SweepResult = {
  scanned: number;
  sent: number;
  errors: number;
};

export async function runSampleNudgeSweep(now: Date = new Date()): Promise<SweepResult> {
  const lookbackStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  // Candidate samples: delivered samples in the last 30 days
  // whose buyer hasn't already converted to a non-sample order
  // from the same seller.
  const candidates = await db
    .select({
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      buyerEmail: orders.buyerEmail,
      buyerUserId: orders.userId,
      buyerName: users.name,
      sampleNudgesSent: orders.sampleNudgesSent,
      deliveredAt: shipments.deliveredAt,
      sellerId: shipments.sellerId,
      sellerBusinessName: sellers.businessName,
      productTitle: orderItems.titleSnapshot,
      productSlug: products.slug,
      productCategoryId: products.categoryId,
    })
    .from(orders)
    .innerJoin(shipments, eq(shipments.orderId, orders.id))
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .leftJoin(products, eq(products.id, orderItems.productId))
    .innerJoin(sellers, eq(sellers.id, shipments.sellerId))
    .leftJoin(users, eq(users.id, orders.userId))
    .where(
      and(
        eq(orders.isSample, true),
        eq(shipments.status, "delivered"),
        gte(shipments.deliveredAt, lookbackStart),
      ),
    );

  // Suppression (buyer already converted with a non-sample order)
  // is checked per-row in the loop — small N, hourly cron.
  const result: SweepResult = { scanned: candidates.length, sent: 0, errors: 0 };

  for (const sample of candidates) {
    if (!sample.deliveredAt) continue;
    if (!sample.buyerUserId) continue;
    if (!sample.sellerId) continue;

    const sellerId = sample.sellerId;
    const buyerUserId = sample.buyerUserId;

    const milestone = dueNudge(sample.deliveredAt, sample.sampleNudgesSent, now);
    if (!milestone) continue;

    // Suppress if buyer already placed a non-sample order from
    // the same seller after the sample was delivered.
    const [converted] = await db
      .select({ id: orders.id })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(
        and(
          eq(orders.userId, buyerUserId),
          eq(orders.isSample, false),
          eq(orderItems.sellerId, sellerId),
          gte(orders.placedAt, sample.deliveredAt),
          ne(orders.id, sample.orderId),
        ),
      )
      .limit(1);
    if (converted) {
      log.info(
        { orderNumber: sample.orderNumber, sellerId },
        "sample conversion detected — suppressing nudge",
      );
      continue;
    }

    try {
      await sendNudge({
        orderId: sample.orderId,
        orderNumber: sample.orderNumber,
        buyerEmail: sample.buyerEmail,
        buyerName: sample.buyerName,
        buyerUserId,
        sellerId,
        sellerBusinessName: sample.sellerBusinessName ?? "the seller",
        productTitle: sample.productTitle,
        productCategoryId: sample.productCategoryId,
        milestone,
        currentNudgesSent: sample.sampleNudgesSent,
      });
      result.sent += 1;
    } catch (err) {
      result.errors += 1;
      captureException(err, {
        area: "samples",
        action: "nudge",
        orderNumber: sample.orderNumber,
        milestone,
      });
    }
  }

  log.info(result, "sample nudge sweep complete");
  return result;
}

async function sendNudge(args: {
  orderId: string;
  orderNumber: string;
  buyerEmail: string;
  buyerName: string | null;
  buyerUserId: string;
  sellerId: string;
  sellerBusinessName: string;
  productTitle: string;
  productCategoryId: string | null;
  milestone: SampleNudgeMilestone;
  currentNudgesSent: string[];
}): Promise<void> {
  const firstName = firstNameOf(args.buyerName);
  const rfqQuery = new URLSearchParams({
    seller: args.sellerId,
    ...(args.productCategoryId ? { categoryId: args.productCategoryId } : {}),
  }).toString();

  await sendSampleConversionNudgeEmail({
    to: args.buyerEmail,
    buyerFirstName: firstName,
    orderNumber: args.orderNumber,
    sellerBusinessName: args.sellerBusinessName,
    productTitle: args.productTitle,
    milestone: args.milestone,
    rfqQuery,
  });

  // Persist that this milestone fired so the next sweep skips it.
  await db
    .update(orders)
    .set({ sampleNudgesSent: [...args.currentNudgesSent, args.milestone] })
    .where(eq(orders.id, args.orderId));

  track({
    event: "sample_nudge_sent",
    distinctId: args.buyerUserId,
    properties: {
      orderNumber: args.orderNumber,
      milestone: args.milestone,
      sellerId: args.sellerId,
    },
  });
}

function firstNameOf(full: string | null): string | null {
  if (!full) return null;
  const [first] = full.trim().split(/\s+/);
  return first ?? null;
}
