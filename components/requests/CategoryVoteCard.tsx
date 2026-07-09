"use client";

/**
 * <CategoryVoteCard /> — a photo tile for a not-yet-live category, shown in
 * the vote grid on /c. The whole card is the vote: tap anywhere to upvote.
 * A count chip floats on the photo; the action line at the bottom flips to
 * a sage "Requested" state once this voter is in. Optimistic count bump;
 * the server dedupes one vote per voter (signed-in or anonymous cookie).
 */

import { CaretUp, Check } from "@phosphor-icons/react";
import Image from "next/image";
import { useState, useTransition } from "react";
import { toast } from "@/components/ui/Toaster";
import { upvoteCategory } from "@/lib/category-requests/actions";

export function CategoryVoteCard({
  slug,
  nameEn,
  descriptionEn,
  heroUrl,
  votes,
  voted,
}: {
  slug: string;
  nameEn: string;
  descriptionEn: string | null;
  /** Resolved category photo (categoryHero) — falls back to a monogram plate. */
  heroUrl: string | null;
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
    <button
      type="button"
      onClick={vote}
      disabled={pending}
      aria-pressed={hasVoted}
      // No aria-label: the accessible name comes from the card's contents
      // (name, description, count, action line) so screen readers hear the
      // same information sighted users see.
      className={`group bg-paper rounded-card flex h-full w-full flex-col overflow-hidden border text-start transition-colors ${
        hasVoted ? "border-sage/60" : "border-mist hover:border-ink"
      } ${pending ? "opacity-60" : ""}`}
    >
      <div className="bg-bone-d relative aspect-[4/3] w-full overflow-hidden">
        {heroUrl ? (
          <Image
            src={heroUrl}
            alt=""
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <span
            aria-hidden
            className="font-serif text-ink/15 absolute inset-0 flex items-center justify-center text-[48px] leading-none"
          >
            {nameEn.charAt(0).toUpperCase()}
          </span>
        )}
        <span
          className={`absolute end-2 top-2 inline-flex items-center gap-1 rounded-pill px-2.5 py-1 text-caption font-medium tabular-nums backdrop-blur-sm ${
            hasVoted ? "bg-sage text-paper" : "bg-paper/85 text-ink"
          }`}
        >
          <CaretUp size={12} weight="bold" aria-hidden />
          {count}
          <span className="sr-only">votes so far</span>
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="font-serif text-h4 text-ink leading-snug">{nameEn}</p>
        {descriptionEn && (
          <p className="text-body-sm text-stone mt-1 line-clamp-2 leading-relaxed">
            {descriptionEn}
          </p>
        )}
        <span
          className={`text-body-sm mt-auto inline-flex items-center gap-1.5 pt-3 font-medium ${
            hasVoted ? "text-sage" : "text-ink group-hover:text-madder transition-colors"
          }`}
        >
          {hasVoted ? (
            <>
              <Check size={16} weight="bold" aria-hidden />
              Requested — thank you
            </>
          ) : (
            <>
              <CaretUp size={16} weight="bold" aria-hidden />
              {pending ? "Counting your vote…" : "Upvote this craft"}
            </>
          )}
        </span>
      </div>
    </button>
  );
}
