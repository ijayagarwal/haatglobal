import Link from "next/link";

/**
 * <FromTheMaker /> — Design System v2 §09 B-05 emotional callout.
 *
 * Per per-seller bundle. Tiny portrait left, short note right. The
 * thank-you copy is templated from the seller's first name + craft, not
 * user-entered (sellers can't write per-order notes yet — that's a P5
 * personalisation feature). Honest mode: no fake "personal note" until
 * sellers actually write them.
 *
 * Portrait sources from the seller's first workshop photo if it's a real
 * HTTP URL (same gate the product-page artisan card uses). Falls back
 * to a tinted block with the craft as caption.
 */
export function FromTheMaker({
  sellerName,
  sellerCraft,
  sellerLocation,
  storySlug,
  portraitUrl,
}: {
  sellerName: string;
  sellerCraft: string | null;
  sellerLocation: string | null;
  storySlug: string | null;
  portraitUrl: string | null;
}) {
  const firstName = sellerName.split(/\s+/)[0] ?? sellerName;
  const craftPhrase = sellerCraft ? sellerCraft.toLowerCase() : "workshop";

  return (
    <aside
      aria-label={`A note from ${sellerName}`}
      className="border-mist bg-paper rounded-card flex items-center gap-4 border p-4"
    >
      <div className="border-mist bg-bone-d relative aspect-square w-16 shrink-0 overflow-hidden rounded-pill border">
        {portraitUrl ? (
          // biome-ignore lint/performance/noImgElement: external/Supabase URL; Next/Image remote patterns land in P6
          <img
            src={portraitUrl}
            alt={`${sellerName}'s portrait`}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-stone text-caption absolute inset-0 flex items-center justify-center text-center uppercase tracking-[1px]">
            {firstName.slice(0, 2)}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-caption text-stone uppercase tracking-[1.5px]">From the maker</p>
        <p className="text-body text-ink font-serif leading-snug">
          “Thank you for choosing my {craftPhrase}.{" "}
          {sellerLocation
            ? `Sending it with care from ${sellerLocation}.`
            : "Sending it with care."}
          ”
        </p>
        {storySlug && (
          <p className="mt-1">
            <Link
              href={`/sellers/${storySlug}`}
              className="text-stone hover:text-ink text-caption underline-offset-4 hover:underline"
            >
              Read {firstName}'s story →
            </Link>
          </p>
        )}
      </div>
    </aside>
  );
}
