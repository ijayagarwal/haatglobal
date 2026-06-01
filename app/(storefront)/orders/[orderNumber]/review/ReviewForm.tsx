"use client";

import { useActionState, useState } from "react";
import { type SubmitReviewState, submitReview } from "@/lib/reviews/actions";

/**
 * Per-line review form — Plan P5.C002.
 *
 * 5-star rating, optional title + body, optional media URLs (paste
 * public Supabase URLs at MVP; the direct-upload UI lands in a
 * follow-up). Anonymous toggle hides the buyer's display name but
 * keeps the userId on the row for moderation.
 *
 * Post-submit, surfaces the moderation outcome inline so the buyer
 * knows whether their review went live, queued for review, or got
 * rejected.
 */
export function ReviewForm({
  orderNumber,
  orderItemId,
  titleSnapshot,
  variantLabelSnapshot,
  photoUrlSnapshot,
  existing,
}: {
  orderNumber: string;
  orderItemId: string;
  titleSnapshot: string;
  variantLabelSnapshot: string | null;
  photoUrlSnapshot: string | null;
  existing?: {
    rating: number;
    title: string | null;
    body: string | null;
    status: string;
    anonymous: boolean;
  };
}) {
  const [rating, setRating] = useState<number>(existing?.rating ?? 0);
  const [state, action, pending] = useActionState<SubmitReviewState | undefined, FormData>(
    submitReview,
    undefined,
  );

  return (
    <form action={action} className="border-mist bg-paper rounded-card border p-5">
      <input type="hidden" name="orderNumber" value={orderNumber} />
      <input type="hidden" name="orderItemId" value={orderItemId} />
      <input type="hidden" name="rating" value={rating} />

      <div className="mb-4 flex items-start gap-4">
        {photoUrlSnapshot ? (
          // biome-ignore lint/performance/noImgElement: Supabase Storage public URL
          <img
            src={photoUrlSnapshot}
            alt=""
            className="border-mist h-20 w-20 flex-shrink-0 rounded border object-cover"
          />
        ) : (
          <div className="border-mist bg-bone-d h-20 w-20 flex-shrink-0 rounded border" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-serif text-h4 text-ink leading-snug">{titleSnapshot}</p>
          {variantLabelSnapshot && (
            <p className="text-body-sm text-stone mt-0.5">{variantLabelSnapshot}</p>
          )}
          {existing && (
            <p className="text-caption text-stone mt-1">
              You previously rated this {existing.rating}/5 ·{" "}
              {existing.status === "published"
                ? "live"
                : existing.status === "flagged"
                  ? "under review"
                  : existing.status}
            </p>
          )}
        </div>
      </div>

      <fieldset className="mb-4">
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Your rating
        </legend>
        <div className="flex items-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              className={`text-h2 leading-none transition-colors ${
                n <= rating ? "text-amber" : "text-mist hover:text-stone"
              }`}
            >
              ★
            </button>
          ))}
          {rating > 0 && <span className="text-body-sm text-stone ms-2">{rating} of 5</span>}
        </div>
      </fieldset>

      <label className="mb-4 block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Headline
          <span className="text-stone/60 ms-1 normal-case">(optional)</span>
        </span>
        <input
          type="text"
          name="title"
          defaultValue={existing?.title ?? ""}
          maxLength={120}
          placeholder="A line that sums it up"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="mb-4 block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          The story
          <span className="text-stone/60 ms-1 normal-case">(optional)</span>
        </span>
        <textarea
          name="body"
          rows={4}
          maxLength={2_000}
          defaultValue={existing?.body ?? ""}
          placeholder="What was the piece like in your hands? How did it ship? What surprised you?"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <details className="mb-4">
        <summary className="text-body-sm text-stone cursor-pointer hover:text-ink">
          Add photos or a short video
          <span className="text-stone/70 ms-1">(optional, up to 5 media)</span>
        </summary>
        <div className="mt-3 flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <input
              key={i}
              type="url"
              name="photoUrls"
              placeholder="https://… (image URL)"
              className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-3 py-2 outline-none"
            />
          ))}
          <input
            type="url"
            name="videoUrls"
            placeholder="https://… (one short video URL, ≤30s)"
            className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-3 py-2 outline-none"
          />
          <p className="text-caption text-stone">
            Direct upload-from-your-phone lands soon. For now, paste a public URL.
          </p>
        </div>
      </details>

      <label className="text-body-sm text-ink mb-4 flex items-center gap-2">
        <input
          type="checkbox"
          name="anonymous"
          defaultChecked={existing?.anonymous}
          className="accent-ink"
        />
        Post anonymously
      </label>

      <button
        type="submit"
        disabled={pending || rating === 0}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-5 py-2.5 text-body-sm font-medium transition-colors"
      >
        {pending ? "Posting…" : existing ? "Update review" : "Post review"}
      </button>

      {state?.message && !state.ok && (
        <p className="text-madder text-body-sm mt-3" role="alert">
          {state.message}
        </p>
      )}
      {state?.ok && (
        <p
          className={`text-body-sm mt-3 ${
            state.status === "published"
              ? "text-sage"
              : state.status === "rejected"
                ? "text-madder"
                : "text-amber"
          }`}
          role="status"
        >
          {state.status === "published" && "Thanks — your review is live on the product page."}
          {state.status === "flagged" &&
            "Filed. We'll have a quick human look before it goes live (usually within a day)."}
          {state.status === "rejected" &&
            "We weren't able to publish this review. If you think that's wrong, reach out to support."}
        </p>
      )}
    </form>
  );
}
