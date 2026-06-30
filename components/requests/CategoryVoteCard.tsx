"use client";

/**
 * <CategoryVoteCard /> — one-click upvote for a not-yet-live category on
 * /requests. Optimistic count bump; the server dedupes one vote per voter
 * (signed-in or anonymous-cookie).
 */

import { CaretUp, Check } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import { toast } from "@/components/ui/Toaster";
import { upvoteCategory } from "@/lib/category-requests/actions";

export function CategoryVoteCard({
  slug,
  nameEn,
  descriptionEn,
  votes,
  voted,
}: {
  slug: string;
  nameEn: string;
  descriptionEn: string | null;
  votes: number;
  voted: boolean;
}) {
  const [count, setCount] = useState(votes);
  const [hasVoted, setHasVoted] = useState(voted);
  const [pending, startTransition] = useTransition();

  function vote() {
    if (hasVoted || pending) return;
    startTransition(async () => {
      const res = await upvoteCategory(slug);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setCount((c) => c + 1);
      setHasVoted(true);
      toast.success("Noted — thanks for telling us.");
    });
  }

  return (
    <div className="border-mist bg-paper rounded-card flex items-center gap-4 border p-4 md:p-5">
      <button
        type="button"
        onClick={vote}
        disabled={hasVoted || pending}
        aria-pressed={hasVoted}
        aria-label={hasVoted ? `Voted for ${nameEn}` : `Upvote ${nameEn}`}
        className={`flex w-14 shrink-0 flex-col items-center gap-0.5 rounded-card border py-2 transition-colors ${
          hasVoted
            ? "border-sage/50 bg-sage-l/30 text-sage cursor-default"
            : "border-mist text-ink hover:border-ink hover:bg-bone-d"
        } ${pending ? "opacity-60" : ""}`}
      >
        {hasVoted ? (
          <Check size={18} weight="bold" aria-hidden />
        ) : (
          <CaretUp size={18} weight="bold" aria-hidden />
        )}
        <span className="font-mono text-body-sm tabular-nums">{count}</span>
      </button>

      <div className="min-w-0 flex-1">
        <p className="font-serif text-h4 text-ink leading-snug">{nameEn}</p>
        {descriptionEn && (
          <p className="text-body-sm text-stone mt-0.5 line-clamp-2 leading-relaxed">
            {descriptionEn}
          </p>
        )}
      </div>
    </div>
  );
}
