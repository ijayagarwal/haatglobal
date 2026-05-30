/**
 * <ProductGallery /> — Design System v2 §09 B-02 gallery.
 *
 * Desktop (md+): vertical stack of 4:5 figures in the 58% left column;
 * the buyer scrolls the page and the gallery flows past the sticky
 * purchase column on the right.
 *
 * Mobile (<md): horizontal scroll-snap carousel — each image takes the
 * full viewport, snapping to centre as the buyer swipes. Counter pill in
 * the bottom-left ("2 / 5") so paging position is always visible without
 * a JS-driven indicator.
 *
 * Both layouts render the same image list; the wrong-breakpoint variant
 * is hidden by CSS so it's free to ship. Photos are <img> tags by design
 * (Supabase Storage URLs need the remote-pattern config in P6.C091).
 *
 * Empty state is a tinted block with "No photo" — happens when a draft
 * is somehow published without media. The page renders honestly either
 * way; the publish path will close this gap in P3.C091.
 */

export type GalleryPhoto = {
  url: string;
  alt: string;
};

export function ProductGallery({
  photos,
  productTitle,
}: {
  photos: GalleryPhoto[];
  productTitle: string;
}) {
  if (photos.length === 0) {
    return (
      <div className="border-mist bg-bone-d aspect-[4/5] flex items-center justify-center rounded-card border">
        <span className="text-stone text-caption">No photo</span>
      </div>
    );
  }

  return (
    <>
      {/* Desktop — vertical stack */}
      <div className="hidden flex-col gap-3 md:flex">
        {photos.map((p, i) => (
          <figure
            // biome-ignore lint/suspicious/noArrayIndexKey: photo URLs may repeat across rows during draft churn — index disambiguates safely for a tiny list
            key={`d-${p.url}-${i}`}
            className="border-mist bg-paper aspect-[4/5] overflow-hidden rounded-card border"
          >
            {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL — Next/Image remote patterns land in P6 */}
            <img
              src={p.url}
              alt={p.alt || `${productTitle} — photo ${i + 1}`}
              className="h-full w-full object-cover"
              loading={i === 0 ? "eager" : "lazy"}
            />
          </figure>
        ))}
      </div>

      {/* Mobile — horizontal scroll-snap carousel */}
      <section className="relative md:hidden" aria-label={`${productTitle} — image gallery`}>
        <div className="snap-x snap-mandatory flex w-full snap-always gap-2 overflow-x-auto pb-2 -mx-6 px-6">
          {photos.map((p, i) => (
            <figure
              // biome-ignore lint/suspicious/noArrayIndexKey: same as desktop variant — small list, index is safe
              key={`m-${p.url}-${i}`}
              className="border-mist bg-paper relative aspect-[4/5] w-[88vw] shrink-0 snap-center overflow-hidden rounded-card border"
            >
              {/* biome-ignore lint/performance/noImgElement: same as desktop variant */}
              <img
                src={p.url}
                alt={p.alt || `${productTitle} — photo ${i + 1}`}
                className="h-full w-full object-cover"
                loading={i === 0 ? "eager" : "lazy"}
              />
              {photos.length > 1 && (
                <span className="bg-ink/70 text-paper absolute bottom-3 start-3 rounded-xs px-2 py-0.5 text-caption font-mono">
                  {i + 1} / {photos.length}
                </span>
              )}
            </figure>
          ))}
        </div>
      </section>
    </>
  );
}
