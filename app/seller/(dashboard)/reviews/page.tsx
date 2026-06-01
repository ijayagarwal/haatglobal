import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { products, reviews, sellers, users } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { ReplyForm } from "./ReplyForm";

export const metadata = { title: "Reviews" };

/**
 * /seller/reviews — Plan P5.C009.
 *
 * Lists every published review on this seller's products, newest
 * first. Each row carries:
 *   • the product (linked to the public product page)
 *   • star rating, headline, body, buyer-supplied media
 *   • the seller's reply (if any) + a one-form-per-review reply
 *     composer
 *
 * Flagged + rejected reviews don't surface — sellers see what the
 * public sees, plus the reply affordance.
 */
export default async function SellerReviewsPage() {
  const profile = await requireSeller("/seller/reviews");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-6">Reviews</h1>
        <Card>
          <EmptyState
            title="Finish your signup first."
            description="The seller dashboard expects a completed seller profile."
          />
        </Card>
      </div>
    );
  }

  const rows = await db
    .select({
      id: reviews.id,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      photoUrls: reviews.photoUrls,
      videoUrls: reviews.videoUrls,
      anonymous: reviews.anonymous,
      sellerResponse: reviews.sellerResponse,
      sellerResponseAt: reviews.sellerResponseAt,
      publishedAt: reviews.publishedAt,
      productSlug: products.slug,
      productTitle: products.titleEn,
      reviewerName: users.name,
    })
    .from(reviews)
    .leftJoin(products, eq(products.id, reviews.productId))
    .leftJoin(users, eq(users.id, reviews.userId))
    .where(eq(reviews.sellerId, seller.id))
    .orderBy(desc(reviews.publishedAt));

  const published = rows.filter((r) => r.publishedAt !== null);

  return (
    <div>
      <h1 className="font-serif text-h1 mb-1">Reviews</h1>
      <p className="text-body text-stone mb-6">
        Every published review on your products. Reply once per review — the words you say in public
        stay public, so think before you post.
      </p>

      {published.length === 0 ? (
        <Card>
          <EmptyState
            title="No reviews yet."
            description="Your first review lands here once a buyer leaves one after delivery. Stay patient — honest reviews take a few weeks of orders to start arriving."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {published.map((r) => (
            <li key={r.id}>
              <Card>
                <article>
                  <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                    <div>
                      <p className="text-amber text-h4">
                        {"★".repeat(r.rating)}
                        <span className="text-mist">{"★".repeat(5 - r.rating)}</span>
                      </p>
                      {r.title && <p className="font-serif text-h4 mt-1 leading-snug">{r.title}</p>}
                    </div>
                    <div className="text-end">
                      <p className="text-body-sm text-ink">
                        {r.anonymous ? "Anonymous buyer" : (r.reviewerName ?? "haat buyer")}
                      </p>
                      <p className="text-caption text-stone">
                        {r.publishedAt && formatDate(r.publishedAt)}
                      </p>
                    </div>
                  </header>

                  {r.productSlug && (
                    <p className="text-caption text-stone mb-3">
                      On{" "}
                      <Link
                        href={`/products/${r.productSlug}`}
                        className="text-ink underline-offset-2 hover:underline"
                      >
                        {r.productTitle}
                      </Link>
                    </p>
                  )}

                  {r.body && (
                    <p className="text-body text-ink/90 leading-relaxed whitespace-pre-line">
                      {r.body}
                    </p>
                  )}

                  {(r.photoUrls.length > 0 || r.videoUrls.length > 0) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {r.photoUrls.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="border-mist block h-16 w-16 overflow-hidden rounded-card border"
                        >
                          {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL */}
                          <img
                            src={url}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        </a>
                      ))}
                    </div>
                  )}

                  <div className="border-mist mt-4 border-t pt-4">
                    {r.sellerResponse ? (
                      <div>
                        <p className="text-label text-indigo uppercase tracking-[1.5px] mb-1">
                          Your reply
                          {r.sellerResponseAt && (
                            <span className="text-stone ms-2 normal-case font-mono">
                              · {formatDate(r.sellerResponseAt)}
                            </span>
                          )}
                        </p>
                        <p className="text-body-sm text-ink/90 whitespace-pre-line">
                          {r.sellerResponse}
                        </p>
                        <details className="mt-3">
                          <summary className="text-caption text-stone hover:text-ink cursor-pointer">
                            Edit reply
                          </summary>
                          <div className="mt-2">
                            <ReplyForm reviewId={r.id} existing={r.sellerResponse} />
                          </div>
                        </details>
                      </div>
                    ) : (
                      <ReplyForm reviewId={r.id} />
                    )}
                  </div>
                </article>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
