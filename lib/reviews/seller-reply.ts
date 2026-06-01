"use server";

/**
 * Seller review reply — Plan P5.C009.
 *
 * Seller posts a public one-shot reply on a review of their own
 * product. The schema lets the seller edit (no "delete" — the
 * audit trail wants the words said in public to stay said), and
 * the action enforces the ownership invariant: the calling
 * seller's id must match the review's sellerId.
 *
 * Markdown not supported at MVP — plain text only, ≤1000 chars.
 * The reply renders on the product page's review card via the
 * existing `sellerResponse` slot.
 */

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, reviews, sellers } from "@/lib/db/schema";
import { log } from "@/lib/log";

export type SellerReplyState = {
  ok: boolean;
  message?: string;
};

const replySchema = z.object({
  reviewId: z.string().uuid(),
  body: z.string().min(2, "Say a few words.").max(1_000),
});

export async function replyToReview(
  _prev: SellerReplyState | undefined,
  form: FormData,
): Promise<SellerReplyState> {
  const parsed = replySchema.safeParse({
    reviewId: form.get("reviewId"),
    body: form.get("body"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid reply." };
  }

  const profile = await requireSeller("/seller/reviews");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return { ok: false, message: "Finish your seller signup first." };
  }

  const [review] = await db
    .select({
      id: reviews.id,
      sellerId: reviews.sellerId,
      productSlug: products.slug,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .where(and(eq(reviews.id, parsed.data.reviewId), eq(reviews.sellerId, seller.id)))
    .limit(1);
  if (!review) {
    return { ok: false, message: "That review isn't on your products." };
  }

  await db
    .update(reviews)
    .set({
      sellerResponse: parsed.data.body,
      sellerResponseAt: new Date(),
    })
    .where(eq(reviews.id, review.id));

  log.info({ reviewId: review.id, sellerId: seller.id }, "seller reply posted");

  revalidatePath("/seller/reviews");
  if (review.productSlug) {
    revalidatePath(`/products/${review.productSlug}`);
  }

  return { ok: true, message: "Reply published." };
}
