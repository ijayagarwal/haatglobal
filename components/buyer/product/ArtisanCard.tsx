import Image from "next/image";
import Link from "next/link";
import { StoryFreshnessDot } from "@/components/brand/StoryFreshnessDot";
import { TierBadge } from "@/components/brand/TierBadge";
import { makeArtisanExcerpt } from "@/lib/buyer/artisan-excerpt";
import { isStoryFresh } from "@/lib/seller/story-freshness";

/**
 * <ArtisanCard /> — Design System v2 §07 / §B-02 maker card.
 *
 * 40/60 split on md+: portrait photo on the start (left in LTR), block of
 * editorial copy on the end. Below md the photo sits above the text.
 *
 * Surfaces what the buyer would otherwise have to hunt for: who made this,
 * where they're based, their trust tier, the first paragraph of their
 * story, and a clear "Read full story" link to the artisan page. The story
 * excerpt is the first 320 characters of the seller's bio with a "…"
 * tacked on when truncated — short enough to scan, long enough to feel
 * personal rather than templated.
 *
 * No portrait: the image column is dropped entirely — a big empty plate
 * read as a broken image and gave the page a dissatisfied feel. Instead
 * the card renders single-column with a small serif-monogram medallion
 * beside the name; the trust strip + story excerpt carry it. Never stock
 * photography.
 */

export type ArtisanCardInput = {
  sellerName: string;
  sellerCraft: string | null;
  sellerCity: string | null;
  sellerState: string | null;
  sellerTier: "new" | "verified" | "trade";
  sellerBio: string | null;
  storySlug: string | null;
  portraitUrl: string | null;
  /** When set, the freshness dot renders next to the tier badge
   *  if the story was updated in the last 90 days. */
  storyUpdatedAt?: Date | null;
};

export function ArtisanCard({ input }: { input: ArtisanCardInput }) {
  const excerpt = makeArtisanExcerpt(input.sellerBio);
  const location =
    input.sellerCity && input.sellerState
      ? `${input.sellerCity}, ${input.sellerState}`
      : (input.sellerCity ?? input.sellerState ?? null);

  const trustStrip = (
    <div className="flex flex-wrap items-center gap-3">
      <TierBadge tier={input.sellerTier} />
      {isStoryFresh(input.storyUpdatedAt ?? null) && <StoryFreshnessDot />}
      {location && <span className="text-body-sm text-stone">{location}</span>}
      {input.sellerCraft && (
        <>
          <span className="text-stone/40" aria-hidden>
            ·
          </span>
          <span className="text-body-sm text-stone">{input.sellerCraft}</span>
        </>
      )}
    </div>
  );

  const quoteAndLink = (
    <>
      {excerpt && (
        <p className="text-body text-ink/85 mt-2 leading-relaxed">
          <span className="font-serif text-h4 text-stone me-1 align-[-2px]">“</span>
          {excerpt}
          <span className="font-serif text-h4 text-stone ms-1 align-[-2px]">”</span>
        </p>
      )}

      {input.storySlug && (
        <p className="mt-3">
          <Link
            href={`/sellers/${input.storySlug}`}
            className="text-ink text-body-sm underline-offset-4 hover:underline"
          >
            Read {firstName(input.sellerName)}'s full story →
          </Link>
        </p>
      )}
    </>
  );

  // No portrait → compact single-column card with a monogram medallion.
  if (!input.portraitUrl) {
    return (
      <section
        aria-label={`Meet the maker: ${input.sellerName}`}
        className="border-mist bg-paper rounded-card mt-16 border p-6 md:p-8"
      >
        <p className="text-label text-stone uppercase tracking-[2px]">Meet the maker</p>
        <div className="mt-3 flex items-center gap-4">
          <span
            aria-hidden
            className="bg-bone-d border-mist text-stone font-serif flex h-14 w-14 shrink-0 items-center justify-center rounded-pill border text-[26px] leading-none"
          >
            {input.sellerName.charAt(0).toUpperCase()}
          </span>
          <h2 className="font-serif text-h2 text-ink leading-tight">{input.sellerName}</h2>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          {trustStrip}
          {quoteAndLink}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label={`Meet the maker: ${input.sellerName}`}
      className="border-mist bg-paper rounded-card mt-16 grid overflow-hidden border md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
    >
      {/* Portrait — 4:5 on mobile, full height on desktop */}
      <div className="border-mist relative aspect-[4/5] md:aspect-auto md:min-h-[320px] md:border-e">
        <Image
          src={input.portraitUrl}
          alt={`Portrait of ${input.sellerName}`}
          fill
          sizes="(min-width: 768px) 40vw, 100vw"
          className="object-cover"
        />
      </div>

      {/* Content */}
      <div className="flex flex-col gap-3 p-6 md:p-8">
        <p className="text-label text-stone uppercase tracking-[2px]">Meet the maker</p>
        <h2 className="font-serif text-h2 text-ink leading-tight">{input.sellerName}</h2>
        {trustStrip}
        {quoteAndLink}
      </div>
    </section>
  );
}

function firstName(full: string): string {
  return full.split(/\s+/)[0] ?? full;
}
