import Link from "next/link";
import type {
  PublishedReview,
  ReviewAggregate,
  ReviewFilters,
  ReviewSort,
} from "@/lib/reviews/query";
import { HelpfulButton } from "./HelpfulButton";

/**
 * Product-page review section — Plan P5.C004 + P5.C006-008.
 *
 * Server component. Renders:
 *   • Aggregate stars + count + per-star distribution bars
 *   • Filter chips (with photos / recent) + sort dropdown
 *   • Up to N published reviews (caller decides via `loadPublishedReviews`)
 *   • Per-review media gallery + seller response + helpful-vote button
 *
 * All sort + filter state lives in the URL searchParams — the chips
 * are <Link> components that re-render the page with new params.
 * Server-rendered, no client state needed.
 */
export function ReviewSection({
  productSlug,
  aggregate,
  reviews,
  currentSort,
  currentFilters,
}: {
  productSlug: string;
  aggregate: ReviewAggregate;
  reviews: PublishedReview[];
  currentSort: ReviewSort;
  currentFilters: ReviewFilters;
}) {
  if (aggregate.count === 0) {
    return (
      <section className="border-mist mt-12 border-t pt-10">
        <h2 className="font-serif text-h2 text-ink">Reviews</h2>
        <p className="text-body text-stone mt-3">
          No reviews yet. Yours could be the first when this piece lands.
        </p>
      </section>
    );
  }

  return (
    <section className="border-mist mt-12 border-t pt-10">
      <header className="mb-8 flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
        <div>
          <h2 className="font-serif text-h2 text-ink">Reviews</h2>
          <div className="mt-3 flex items-baseline gap-3">
            <p className="font-serif text-display text-ink leading-none">
              {aggregate.avg.toFixed(1)}
            </p>
            <Stars value={aggregate.avg} />
            <p className="text-body-sm text-stone">
              {aggregate.count} {aggregate.count === 1 ? "review" : "reviews"}
            </p>
          </div>
        </div>

        <ul className="flex w-full flex-col gap-1.5 md:w-80">
          {[5, 4, 3, 2, 1].map((star) => {
            const n = aggregate.distribution[star - 1];
            const pct = aggregate.count === 0 ? 0 : (n / aggregate.count) * 100;
            return (
              <li key={star} className="flex items-center gap-3 text-caption text-stone">
                <span className="w-3 tabular-nums">{star}</span>
                <span className="text-amber">★</span>
                <div className="border-mist bg-bone-d/40 h-2 flex-1 overflow-hidden rounded-pill border">
                  <div className="bg-ink h-full" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-8 tabular-nums text-end">{n}</span>
              </li>
            );
          })}
        </ul>
      </header>

      <FilterAndSort
        productSlug={productSlug}
        currentSort={currentSort}
        currentFilters={currentFilters}
      />

      {reviews.length === 0 ? (
        <p className="text-body text-stone mt-6">
          No reviews match those filters. Try clearing one or two.
        </p>
      ) : (
        <ul className="flex flex-col gap-6">
          {reviews.map((r) => (
            <li key={r.id} className="border-mist border-t pt-6 first:border-t-0 first:pt-0">
              <ReviewCard review={r} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ReviewCard({ review }: { review: PublishedReview }) {
  const displayName = review.reviewerName ?? (review.anonymous ? "Anonymous buyer" : "haat buyer");
  return (
    <article>
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <div>
          <Stars value={review.rating} size="sm" />
          {review.title && (
            <p className="font-serif text-h4 text-ink mt-1.5 leading-snug">{review.title}</p>
          )}
        </div>
        <div className="text-end">
          <p className="text-body-sm text-ink">{displayName}</p>
          <div className="mt-1 flex items-center justify-end gap-2">
            <VerifiedPurchaseBadge />
            {review.publishedAt && (
              <span className="text-caption text-stone">{formatDate(review.publishedAt)}</span>
            )}
          </div>
        </div>
      </header>

      {review.body && (
        <p className="text-body text-ink/90 leading-relaxed whitespace-pre-line">{review.body}</p>
      )}

      {(review.photoUrls.length > 0 || review.videoUrls.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {review.photoUrls.map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="border-mist block h-20 w-20 overflow-hidden rounded-card border"
            >
              {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL */}
              <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
            </a>
          ))}
          {review.videoUrls.map((url) => (
            <a
              key={url}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="border-mist bg-bone-d/40 inline-flex h-20 w-20 items-center justify-center rounded-card border text-caption text-stone"
            >
              ▶ video
            </a>
          ))}
        </div>
      )}

      {review.sellerResponse && (
        <div className="border-indigo/30 bg-indigo-l/30 rounded-card mt-4 border-l-2 p-3">
          <p className="text-label text-indigo uppercase tracking-[1.5px]">From the seller</p>
          <p className="text-body-sm text-ink/90 mt-1 whitespace-pre-line">
            {review.sellerResponse}
          </p>
        </div>
      )}

      <div className="mt-3">
        <HelpfulButton reviewId={review.id} initialCount={review.helpfulCount} />
      </div>
    </article>
  );
}

function FilterAndSort({
  productSlug,
  currentSort,
  currentFilters,
}: {
  productSlug: string;
  currentSort: ReviewSort;
  currentFilters: ReviewFilters;
}) {
  const base = `/products/${productSlug}`;

  // Build the next-state URL when a chip / sort toggles. We pass
  // through the current state + flip just the one knob.
  const withParams = (overrides: Record<string, string | null>) => {
    const params = new URLSearchParams();
    if (currentSort !== "helpful") params.set("reviewSort", currentSort);
    if (currentFilters.withMedia) params.set("withMedia", "1");
    if (currentFilters.recentOnly) params.set("recentOnly", "1");
    if (currentFilters.fromCountry) params.set("fromCountry", currentFilters.fromCountry);
    for (const [k, v] of Object.entries(overrides)) {
      if (v === null) params.delete(k);
      else params.set(k, v);
    }
    const qs = params.toString();
    return qs ? `${base}?${qs}#reviews` : `${base}#reviews`;
  };

  const sorts: Array<{ key: ReviewSort; label: string }> = [
    { key: "helpful", label: "Most helpful" },
    { key: "recent", label: "Most recent" },
    { key: "highest", label: "Highest rated" },
    { key: "lowest", label: "Lowest rated" },
  ];

  return (
    <div
      id="reviews"
      className="border-mist mt-4 flex flex-wrap items-center gap-2 border-t border-b py-3"
    >
      <span className="text-label text-stone uppercase tracking-[1.5px] me-2">Filter</span>
      <FilterChip
        active={!!currentFilters.withMedia}
        href={withParams({ withMedia: currentFilters.withMedia ? null : "1" })}
      >
        With photos
      </FilterChip>
      <FilterChip
        active={!!currentFilters.recentOnly}
        href={withParams({ recentOnly: currentFilters.recentOnly ? null : "1" })}
      >
        Last 90 days
      </FilterChip>
      {currentFilters.fromCountry && (
        <FilterChip active href={withParams({ fromCountry: null })}>
          From {currentFilters.fromCountry} ✕
        </FilterChip>
      )}

      <span className="text-label text-stone uppercase tracking-[1.5px] ms-auto me-2">Sort</span>
      <div className="flex flex-wrap gap-1">
        {sorts.map((s) => (
          <Link
            key={s.key}
            href={withParams({ reviewSort: s.key === "helpful" ? null : s.key })}
            aria-current={s.key === currentSort ? "true" : undefined}
            className={
              s.key === currentSort
                ? "bg-ink text-paper text-caption rounded-pill px-3 py-1"
                : "border-mist text-stone hover:border-ink hover:text-ink text-caption rounded-pill border px-3 py-1 transition-colors"
            }
          >
            {s.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

function FilterChip({
  active,
  href,
  children,
}: {
  active: boolean;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={
        active
          ? "bg-ink text-paper text-caption rounded-pill px-3 py-1"
          : "border-mist text-stone hover:border-ink hover:text-ink text-caption rounded-pill border px-3 py-1 transition-colors"
      }
    >
      {children}
    </Link>
  );
}

/**
 * Verified-purchase pill — Plan P5.C091.
 *
 * Every review on haat is tied to a delivered order_item (the
 * schema enforces it via the (orderItemId, userId) unique), so
 * the badge always shows. The sage checkmark gives the trust
 * signal a clear visual weight beyond a stray sage-text string.
 */
function VerifiedPurchaseBadge() {
  return (
    <span
      className="bg-sage/10 text-sage border-sage/40 text-caption inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium"
      title="The buyer placed this order through haat — the review is tied to a real shipment."
    >
      <span aria-hidden>✓</span>
      Verified purchase
    </span>
  );
}

function Stars({ value, size = "md" }: { value: number; size?: "sm" | "md" }) {
  const cls = size === "sm" ? "text-body-sm" : "text-h4";
  const rounded = Math.round(value);
  return (
    <span role="img" aria-label={`${value.toFixed(1)} of 5`} className={`${cls} text-amber`}>
      {"★".repeat(rounded)}
      <span className="text-mist">{"★".repeat(5 - rounded)}</span>
    </span>
  );
}

function formatDate(d: Date): string {
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
