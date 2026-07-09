"use client";

/**
 * Triggers the listing generation on mount, cycles brand-voice messages
 * over the RangoliLoader while the call runs (~30-60s on Sonnet 4.6),
 * and forwards to /review on success. Failures land inline with a
 * Retry button — the action is idempotent at the row level, so re-running
 * just overwrites the previous draft.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { RangoliLoader } from "@/components/brand/RangoliLoader";
import { Button } from "@/components/ui/Button";
import { type GenerateListingResult, generateListing } from "@/lib/seller/listing-generate";

const MESSAGES = [
  "Looking at your photos…",
  "Naming what we see…",
  "Drafting the title…",
  "Writing the description…",
  "Choosing an HS code…",
  "Sizing it up…",
  "Estimating a price band…",
  "Final pass…",
];

export function ListingGenerationRunner({
  productId,
  reviewHref,
}: {
  productId: string;
  reviewHref: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [messageIdx, setMessageIdx] = useState(0);
  const started = useRef(false);

  function trigger() {
    setError(null);
    setMessageIdx(0);
    startTransition(async () => {
      const result: GenerateListingResult = await generateListing(productId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      router.push(reviewHref);
    });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: one-shot mount kick; trigger captures stable IDs via closure
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    trigger();
  }, []);

  useEffect(() => {
    if (!pending) return;
    const id = setInterval(() => {
      setMessageIdx((i) => (i + 1) % MESSAGES.length);
    }, 4500);
    return () => clearInterval(id);
  }, [pending]);

  if (error) {
    return (
      <div className="border-mist bg-paper rounded-card flex flex-col items-center gap-4 border p-10 text-center">
        <h2 className="font-serif text-h3">The AI hit a snag.</h2>
        <p className="text-body text-stone max-w-md">{error}</p>
        <Button type="button" size="lg" onClick={trigger}>
          Try again
        </Button>
        {/* Escape hatch — the AI is optional. Photos, notes, and category are
            already saved on the draft, so the manual editor can finish it. */}
        <Link
          href={`${reviewHref}?flow=manual`}
          className="text-body-sm text-ink underline underline-offset-4 hover:text-madder"
        >
          Or finish it yourself in the manual editor
        </Link>
      </div>
    );
  }

  return (
    <div className="border-mist bg-paper rounded-card flex flex-col items-center gap-6 border p-10 text-center">
      <RangoliLoader size={14} />
      <p
        role="status"
        aria-live="polite"
        className="text-body text-ink font-serif italic text-[22px]"
      >
        {MESSAGES[messageIdx]}
      </p>
      <p className="text-caption text-stone">Usually 30 to 60 seconds. Stay on this tab.</p>
    </div>
  );
}
