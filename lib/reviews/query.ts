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

import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { orders, reviews, users } from "@/lib/db/schema";

export const REVIEW_SORTS = ["helpful", "recent", "lowest", "highest"] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export type ReviewFilters = {
  /** Only return reviews that include at least one photo or video. */
  withMedia?: boolean;
  /** ISO 3166-1 alpha-2 country of the buyer's ship-to (e.g. "US"). */
  fromCountry?: string;
  /** Only reviews ≤ 90 days old. */
  recentOnly?: boolean;
};

export const RECENT_WINDOW_DAYS = 90;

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
 * Fetch published reviews for a product with optional filter + sort.
 * Plan P5.C006-008.
 *
 * Sort options:
 *   helpful  → (helpful desc, published desc) — default
 *   recent   → (published desc)
 *   lowest   → (rating asc, helpful desc)
 *   highest  → (rating desc, helpful desc)
 *
 * Filters (all optional, combinable):
 *   withMedia       → at least one photo OR video on the review
 *   fromCountry     → buyer's ship-to country code (via orders join)
 *   recentOnly      → published within RECENT_WINDOW_DAYS
 */
export async function loadPublishedReviews(
  productId: string,
  options: {
    limit?: number;
    offset?: number;
    sort?: ReviewSort;
    filters?: ReviewFilters;
  } = {},
): Promise<PublishedReview[]> {
  const limit = options.limit ?? 12;
  const offset = options.offset ?? 0;
  const sort = options.sort ?? "helpful";
  const filters = options.filters ?? {};

  // Build the WHERE conjunction lazily so we don't pay for joins we
  // don't need (only `fromCountry` needs the orders join).
  const conditions = [eq(reviews.productId, productId), eq(reviews.status, "published")];
  if (filters.withMedia) {
    // At least one entry in photoUrls OR videoUrls. jsonb_array_length
    // is the canonical Postgres check.
    conditions.push(
      sql`(jsonb_array_length(${reviews.photoUrls}) > 0 OR jsonb_array_length(${reviews.videoUrls}) > 0)`,
    );
  }
  if (filters.recentOnly) {
    const cutoff = new Date(Date.now() - RECENT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    conditions.push(gt(reviews.publishedAt, cutoff));
  }

  const needsOrderJoin = !!filters.fromCountry;
  if (filters.fromCountry) {
    conditions.push(sql`${orders.shipTo}->>'country' = ${filters.fromCountry}`);
  }

  const orderBy = (() => {
    switch (sort) {
      case "recent":
        return [desc(reviews.publishedAt)];
      case "lowest":
        return [asc(reviews.rating), desc(reviews.helpfulCount)];
      case "highest":
        return [desc(reviews.rating), desc(reviews.helpfulCount)];
      case "helpful":
        return [desc(reviews.helpfulCount), desc(reviews.publishedAt)];
    }
  })();

  let query = db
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
    .$dynamic();
  if (needsOrderJoin) {
    query = query.innerJoin(orders, eq(orders.id, reviews.orderId));
  }
  const rows = await query
    .where(and(...conditions))
    .orderBy(...orderBy)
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
