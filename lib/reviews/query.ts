import "server-only";

/**
 * Review queries — Plan P5.C004.
 *
 * Two reads the product page makes:
 *   • aggregate (count + avg + 1-5 distribution) for the stars + bar chart
 *   • paginated list of published reviews for the timeline section
 *
 * Both scope to `status='published'` — flagged + rejected reviews
 * never surface to buyers. Aggregate uses the same predicate so
 * unpublished reviews don't lift the average.
 */

import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { reviews, users } from "@/lib/db/schema";

export type ReviewAggregate = {
  count: number;
  avg: number;
  /** Per-star distribution: index 0 = 1-star count, index 4 = 5-star count. */
  distribution: [number, number, number, number, number];
};

export async function loadReviewAggregate(productId: string): Promise<ReviewAggregate> {
  const rows = await db
    .select({
      rating: reviews.rating,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(reviews)
    .where(and(eq(reviews.productId, productId), eq(reviews.status, "published")))
    .groupBy(reviews.rating);

  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let total = 0;
  let weighted = 0;
  for (const row of rows) {
    const idx = row.rating - 1;
    const count = Number(row.count);
    if (idx >= 0 && idx < 5) {
      distribution[idx] = count;
      total += count;
      weighted += row.rating * count;
    }
  }
  return {
    count: total,
    avg: total === 0 ? 0 : Math.round((weighted / total) * 10) / 10,
    distribution,
  };
}

export type PublishedReview = {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  photoUrls: string[];
  videoUrls: string[];
  helpfulCount: number;
  publishedAt: Date | null;
  reviewerName: string | null;
  anonymous: boolean;
  sellerResponse: string | null;
  sellerResponseAt: Date | null;
};

/**
 * Fetch published reviews for a product, newest first. Caller paginates
 * via limit/offset; defaults to 12 (Design System §B-02 layout slot).
 */
export async function loadPublishedReviews(
  productId: string,
  limit = 12,
  offset = 0,
): Promise<PublishedReview[]> {
  const rows = await db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      photoUrls: reviews.photoUrls,
      videoUrls: reviews.videoUrls,
      helpfulCount: reviews.helpfulCount,
      publishedAt: reviews.publishedAt,
      anonymous: reviews.anonymous,
      sellerResponse: reviews.sellerResponse,
      sellerResponseAt: reviews.sellerResponseAt,
      reviewerName: users.name,
    })
    .from(reviews)
    .leftJoin(users, eq(users.id, reviews.userId))
    .where(and(eq(reviews.productId, productId), eq(reviews.status, "published")))
    .orderBy(desc(reviews.helpfulCount), desc(reviews.publishedAt))
    .limit(limit)
    .offset(offset);

  return rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    title: r.title,
    body: r.body,
    photoUrls: r.photoUrls ?? [],
    videoUrls: r.videoUrls ?? [],
    helpfulCount: r.helpfulCount,
    publishedAt: r.publishedAt,
    // Hide the reviewer's name when anonymous=true. We still keep it
    // on the row server-side for moderation, just don't render it.
    reviewerName: r.anonymous ? null : r.reviewerName,
    anonymous: r.anonymous,
    sellerResponse: r.sellerResponse,
    sellerResponseAt: r.sellerResponseAt,
  }));
}
