"use server";

/**
 * Review submission action — Plan P5.C002 + C003.
 *
 * Verifies the buyer owns the line + the shipment landed at
 * `delivered`, runs the AI moderator, persists the review at the
 * status the moderator's confidence implies (published / flagged /
 * rejected), and revalidates the product page.
 *
 * Idempotency via the (orderItemId, userId) unique index — a
 * resubmit overwrites the prior row through ON CONFLICT DO UPDATE
 * rather than erroring; the buyer can edit a typo.
 */

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  orderItems,
  orders,
  reviewHelpful,
  reviews,
  reviews as reviewsTable,
  shipments,
} from "@/lib/db/schema";
import { log } from "@/lib/log";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { recomputeAndApplyTier } from "@/lib/seller/tier-apply";
import { moderateReview, nextStatusFromModeration } from "./moderation";

export type SubmitReviewState = {
  ok: boolean;
  message?: string;
  status?: "published" | "flagged" | "rejected";
};

const submitSchema = z.object({
  orderNumber: z.string().min(1),
  orderItemId: z.string().uuid(),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().max(120).optional(),
  body: z.string().max(2_000).optional(),
  photoUrls: z.array(z.string().url()).max(5).default([]),
  videoUrls: z.array(z.string().url()).max(1).default([]),
  anonymous: z.coerce.boolean().optional().default(false),
});

export async function submitReview(
  _prev: SubmitReviewState | undefined,
  form: FormData,
): Promise<SubmitReviewState> {
  const parsed = submitSchema.safeParse({
    orderNumber: form.get("orderNumber"),
    orderItemId: form.get("orderItemId"),
    rating: form.get("rating"),
    title: form.get("title") ?? undefined,
    body: form.get("body") ?? undefined,
    photoUrls: form.getAll("photoUrls").map(String).filter(Boolean),
    videoUrls: form.getAll("videoUrls").map(String).filter(Boolean),
    anonymous: form.get("anonymous") === "on",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the review fields.",
    };
  }
  const input = parsed.data;

  // Combined media cap: spec says ≤5 total (photos + videos).
  if (input.photoUrls.length + input.videoUrls.length > 5) {
    return {
      ok: false,
      message: "Up to 5 media total — trim a few before submitting.",
    };
  }

  const profile = await requireUser(`/orders/${input.orderNumber}/review`);

  // Resolve the line + ownership.
  const [row] = await db
    .select({
      orderItemId: orderItems.id,
      orderId: orders.id,
      productId: orderItems.productId,
      sellerId: orderItems.sellerId,
      buyerUserId: orders.userId,
      buyerEmail: orders.buyerEmail,
      shipmentStatus: shipments.status,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .leftJoin(
      shipments,
      and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, orderItems.sellerId)),
    )
    .where(and(eq(orderItems.id, input.orderItemId), eq(orders.orderNumber, input.orderNumber)))
    .limit(1);
  if (!row) {
    return { ok: false, message: "That item isn't on this order." };
  }
  if (!row.productId || !row.sellerId) {
    return {
      ok: false,
      message: "Seller or product reference missing — contact support to leave a review.",
    };
  }
  // Buyer must be the order owner OR (for guest orders) match the buyer email.
  const owns =
    (row.buyerUserId && row.buyerUserId === profile.id) ||
    (!row.buyerUserId && profile.email === row.buyerEmail);
  if (!owns) {
    return { ok: false, message: "Sign in to the account that placed this order." };
  }
  if (row.shipmentStatus !== "delivered") {
    return {
      ok: false,
      message: "Leave a review once the order arrives.",
    };
  }

  // Run AI moderation.
  const moderation = await moderateReview({
    rating: input.rating,
    title: input.title,
    body: input.body,
  });
  const nextStatus = nextStatusFromModeration(moderation);
  const publishedAt = nextStatus === "published" ? new Date() : null;

  try {
    await db
      .insert(reviews)
      .values({
        orderItemId: input.orderItemId,
        orderId: row.orderId,
        productId: row.productId,
        sellerId: row.sellerId,
        userId: profile.id,
        rating: input.rating,
        title: input.title,
        body: input.body,
        photoUrls: input.photoUrls,
        videoUrls: input.videoUrls,
        anonymous: input.anonymous,
        status: nextStatus,
        moderationLabel: moderation.label,
        moderationConfidence: moderation.confidence,
        moderationNotes: moderation.notes ?? null,
        publishedAt,
      })
      .onConflictDoUpdate({
        target: [reviews.orderItemId, reviews.userId],
        set: {
          rating: input.rating,
          title: input.title,
          body: input.body,
          photoUrls: input.photoUrls,
          videoUrls: input.videoUrls,
          anonymous: input.anonymous,
          status: nextStatus,
          moderationLabel: moderation.label,
          moderationConfidence: moderation.confidence,
          moderationNotes: moderation.notes ?? null,
          publishedAt,
        },
      });
  } catch (err) {
    captureException(err, { tags: { area: "reviews", action: "submit" } });
    return { ok: false, message: "Could not save your review — please try again." };
  }

  log.info(
    {
      orderItemId: input.orderItemId,
      productId: row.productId,
      sellerId: row.sellerId,
      status: nextStatus,
      moderationLabel: moderation.label,
      moderationConfidence: moderation.confidence,
    },
    "review submitted",
  );

  track({
    event: "review_submitted",
    distinctId: profile.id,
    properties: {
      productId: row.productId,
      sellerId: row.sellerId,
      rating: input.rating,
      status: nextStatus,
      hasPhotos: input.photoUrls.length > 0,
      hasVideo: input.videoUrls.length > 0,
    },
  });

  // Tier rollup recompute + evaluation (P5.C011). Only fire on
  // published reviews — a pending/flagged/rejected review shouldn't
  // sway the avg-rating math.
  if (nextStatus === "published") {
    recomputeAndApplyTier(row.sellerId).catch((err) => {
      captureException(err, {
        tags: { area: "tier", trigger: "review-submitted" },
        extra: { sellerId: row.sellerId },
      });
    });
  }

  // Always revalidate the product page so a published review surfaces
  // immediately. Flagged + rejected still need the buyer's outcome
  // page to refresh.
  revalidatePath(`/orders/${input.orderNumber}`);
  // Slug lookup avoided here — `/products/[slug]` revalidates on next
  // navigation since the product page is dynamic.

  return { ok: true, status: nextStatus };
}

// ---------------------------------------------------------------------------
// Helpful upvote (P5.C004)
// ---------------------------------------------------------------------------

export type HelpfulState = { ok: boolean; message?: string };

export async function toggleReviewHelpful(
  _prev: HelpfulState | undefined,
  form: FormData,
): Promise<HelpfulState> {
  const reviewId = form.get("reviewId");
  if (typeof reviewId !== "string" || !reviewId) {
    return { ok: false, message: "Missing review id." };
  }

  const profile = await requireUser("/");

  // Insert-or-delete the helpful row + adjust the denormalised count.
  // Transactional so the count never drifts from the per-vote rows.
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: reviewHelpful.id })
      .from(reviewHelpful)
      .where(and(eq(reviewHelpful.reviewId, reviewId), eq(reviewHelpful.userId, profile.id)))
      .limit(1);
    if (existing) {
      await tx.delete(reviewHelpful).where(eq(reviewHelpful.id, existing.id));
      await tx
        .update(reviewsTable)
        .set({ helpfulCount: sql`${reviewsTable.helpfulCount} - 1` })
        .where(eq(reviewsTable.id, reviewId));
    } else {
      await tx.insert(reviewHelpful).values({ reviewId, userId: profile.id });
      await tx
        .update(reviewsTable)
        .set({ helpfulCount: sql`${reviewsTable.helpfulCount} + 1` })
        .where(eq(reviewsTable.id, reviewId));
    }
  });

  revalidatePath("/products");
  return { ok: true };
}
