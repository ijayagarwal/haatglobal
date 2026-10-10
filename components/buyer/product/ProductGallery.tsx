"use client";

import { ArrowsOutSimple } from "@phosphor-icons/react";
import Image from "next/image";
import { useRef, useState } from "react";
import { ProductLightbox } from "@/components/buyer/product/ProductLightbox";

/**
 * <ProductGallery /> — Design System v2 §09 B-02 gallery.
 *
 * Desktop (md+): a thumbnail rail beside ONE large main image (not a
 * vertical stack of every photo — that turned the page into an endless
 * scroll). Hovering, clicking, or focusing a thumbnail swaps the main
 * image; the buy column stays pinned to the right and the description
 * follows below. Clicking the main image opens the full-screen lightbox.
 *
 * Mobile (<md): horizontal scroll-snap carousel — each image takes the
 * full viewport, snapping to centre as the buyer swipes. A small "Tap
 * to view" hint badge sits on the first photo so the buyer knows the
 * surface is interactive; row-level dot indicators below the carousel
 * track progress across all photos at once.
 *
 * Tap on any photo (mobile or desktop) opens <ProductLightbox /> at
 * that index — a full-screen Radix Dialog with its own swipe-row +
 * counter + dots, where buyers go to inspect.
 *
 * Both layouts render the same image list; the wrong-breakpoint variant
 * is hidden by CSS so it's free to ship.
 *
 * Photos are shown WHOLE (object-contain on paper), never cropped — the
 * same rule as the product card: seller photos aren't uniformly framed, and
 * cropping hid the very piece being sold. The mobile dots follow the photo
 * in view.
 *
 * Empty state is a tinted block with "No photo" — happens when a draft
 * is somehow published without media. The page renders honestly either
 * way.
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
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  // Which photo fills the desktop main frame. Clamped defensively in case
  // the photo list ever shrinks under a stale index.
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, photos.length - 1);
  // Which photo the mobile carousel is showing — drives the dots.
  const [inView, setInView] = useState(0);
  const railRef = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  function trackScroll() {
    if (frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const rail = railRef.current;
      const first = rail?.firstElementChild as HTMLElement | null;
      if (!rail || !first) return;
      const step = first.offsetWidth + 8; // slide + gap-2
      setInView(Math.max(0, Math.min(photos.length - 1, Math.round(rail.scrollLeft / step))));
    });
  }

  function openLightbox(i: number) {
    setLightboxIndex(i);
    setLightboxOpen(true);
  }

  if (photos.length === 0) {
    return (
      <div className="border-mist bg-bone-d aspect-[4/5] flex items-center justify-center rounded-card border">
        <span className="text-stone text-caption">No photo</span>
      </div>
    );
  }

  const main = photos[active];

  return (
    <>
      {/* Desktop — thumbnail rail + one main image */}
      <div className="hidden gap-3 md:flex">
        {photos.length > 1 && (
          <div
            className="flex w-16 shrink-0 flex-col gap-2 lg:w-20"
            role="tablist"
            aria-label={`${productTitle} — choose a photo`}
          >
            {photos.map((p, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: photo URLs may repeat during draft churn — index disambiguates a tiny list
                key={`t-${p.url}-${i}`}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={`Show photo ${i + 1} of ${photos.length}`}
                onClick={() => setSelected(i)}
                onMouseEnter={() => setSelected(i)}
                onFocus={() => setSelected(i)}
                className={`relative aspect-[4/5] overflow-hidden rounded-xs border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder ${
                  i === active ? "border-ink" : "border-mist hover:border-stone"
                }`}
              >
                <Image src={p.url} alt="" fill sizes="80px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => openLightbox(active)}
          aria-label={`View ${productTitle} — photo ${active + 1} of ${photos.length}, full screen`}
          className="group border-mist bg-paper relative aspect-[4/5] min-w-0 flex-1 overflow-hidden rounded-card border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
        >
          <Image
            src={main.url}
            alt={main.alt || `${productTitle} — photo ${active + 1}`}
            fill
            sizes="(min-width: 1280px) 620px, 52vw"
            priority
            className="object-contain p-3 transition-transform duration-500 group-hover:scale-[1.01]"
          />
          <span
            aria-hidden
            className="bg-ink/70 text-paper text-caption absolute bottom-3 end-3 inline-flex items-center gap-1 rounded-pill px-2.5 py-1 opacity-0 transition-opacity group-hover:opacity-100"
          >
            <ArrowsOutSimple size={12} weight="bold" />
            Click to view full
          </span>
        </button>
      </div>

      {/*
       * Mobile — horizontal scroll-snap carousel.
       *
       * min-w-0 is load-bearing: ProductGallery renders as a fragment, so
       * this <section> is a direct CSS Grid item of the product page's
       * two-column grid. Without min-w-0 the grid item defaults to
       * min-width:auto and expands to fit the carousel's intrinsic content
       * width (N × 88vw of non-shrinking images), which blew the whole
       * document out to several times the viewport width and collapsed the
       * page into a narrow left strip on mobile. min-w-0 lets the item
       * shrink to the track width; the inner overflow-x-auto then scrolls
       * the images instead of stretching the document.
       */}
      <section
        className="relative min-w-0 md:hidden"
        aria-label={`${productTitle} — image gallery`}
      >
        <div
          ref={railRef}
          onScroll={trackScroll}
          className="snap-x snap-mandatory -mx-6 flex w-full snap-always gap-2 overflow-x-auto px-6 pb-2"
        >
          {photos.map((p, i) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: same as desktop variant — small list, index is safe
              key={`m-${p.url}-${i}`}
              type="button"
              onClick={() => openLightbox(i)}
              aria-label={`View ${productTitle} — photo ${i + 1} of ${photos.length}`}
              className="border-mist bg-paper relative aspect-[4/5] w-[88vw] shrink-0 snap-center overflow-hidden rounded-card border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
            >
              <Image
                src={p.url}
                alt={p.alt || `${productTitle} — photo ${i + 1}`}
                fill
                sizes="88vw"
                priority={i === 0}
                className="object-contain p-2"
              />
              {/* Tap-to-view affordance on the first photo so the buyer
                  knows the surface is interactive. Hidden after the
                  first photo so it doesn't repeat noise. */}
              {i === 0 && photos.length > 1 && (
                <span
                  aria-hidden
                  className="bg-ink/70 text-paper text-caption absolute bottom-3 end-3 inline-flex items-center gap-1 rounded-pill px-2.5 py-1"
                >
                  <ArrowsOutSimple size={12} weight="bold" />
                  Tap to view
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Row-level dot indicator (only when >1 photo). Sits below the
            carousel, mirrors the lightbox's bottom dots so buyers learn
            the pattern in one place. CSS-only — the carousel uses
            scroll-snap, and dots are non-interactive at this level
            (tapping a photo opens the lightbox where swipe is primary). */}
        {photos.length > 1 && (
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {photos.map((_, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: stable position indicator
                key={`gdot-${i}`}
                aria-hidden
                className={`h-1.5 rounded-pill transition-all duration-300 ${
                  i === inView ? "bg-ink w-4" : "bg-mist w-1.5"
                }`}
              />
            ))}
            <span className="sr-only" aria-live="polite">
              Photo {inView + 1} of {photos.length}
            </span>
          </div>
        )}
      </section>

      <ProductLightbox
        photos={photos}
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
        initialIndex={lightboxIndex}
        productTitle={productTitle}
      />
    </>
  );
}
