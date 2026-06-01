"use client";

import { useActionState, useOptimistic, useTransition } from "react";
import { type HelpfulState, toggleReviewHelpful } from "@/lib/reviews/actions";

/**
 * Helpful-vote toggle — Plan P5.C004.
 *
 * The button optimistically updates the visible count + thumbs-up
 * state so the buyer sees the change before the server roundtrip
 * completes. On revalidate, the server-rendered count overwrites
 * the optimistic one if they diverge (rare; mid-air conflict).
 */
export function HelpfulButton({
  reviewId,
  initialCount,
}: {
  reviewId: string;
  initialCount: number;
}) {
  const [, action] = useActionState<HelpfulState | undefined, FormData>(
    toggleReviewHelpful,
    undefined,
  );
  const [, startTransition] = useTransition();

  type Optimistic = { count: number; voted: boolean };
  const [opt, setOpt] = useOptimistic<Optimistic>({ count: initialCount, voted: false });

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    startTransition(() => {
      setOpt((prev) => ({
        count: prev.voted ? prev.count - 1 : prev.count + 1,
        voted: !prev.voted,
      }));
      action(form);
    });
  }

  return (
    <form onSubmit={onSubmit}>
      <input type="hidden" name="reviewId" value={reviewId} />
      <button
        type="submit"
        className={`text-caption inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 transition-colors ${
          opt.voted
            ? "border-ink bg-ink text-paper"
            : "border-mist text-stone hover:border-ink hover:text-ink"
        }`}
      >
        <span aria-hidden>👍</span>
        <span>Helpful {opt.count > 0 && `· ${opt.count}`}</span>
      </button>
    </form>
  );
}
