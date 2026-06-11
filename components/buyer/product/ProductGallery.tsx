"use client";

import { ArrowsOutSimple } from "@phosphor-icons/react";
import Image from "next/image";
import { useState } from "react";
import { ProductLightbox } from "@/components/buyer/product/ProductLightbox";

/**
 * <ProductGallery /> — Design System v2 §09 B-02 gallery.
 *
 * Desktop (md+): vertical stack of 4:5 figures in the 58% left column;
 * the buyer scrolls the page and the gallery flows past the sticky
 * purchase column on the right.
 *
 * Mobile (<md): horizontal scroll-snap carousel — each image takes the
 * full viewport, snapping to centre as the buyer swipes. A small "Tap
 * to view" hint badge sits on the first photo so the buyer knows the
 * surface is interactive; row-level dot indicators below the carousel
 * track progress across all photos at once (the per-figure "N / M"
 * counter only showed the current slot, which was confusing).
 *
 * Tap on any photo (mobile or desktop) opens <ProductLightbox /> at
 * that index. The lightbox is a full-screen Radix Dialog with its own
 * swipe-row + counter + dots — that's where buyers go to inspect.
 *
 * Both layouts render the same image list; the wrong-breakpoint
 * variant is hidden by CSS so it's free to ship.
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

  return (
    <>
      {/* Desktop — vertical stack */}
      <div className="hidden flex-col gap-3 md:flex">
        {photos.map((p, i) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: photo URLs may repeat across rows during draft churn — index disambiguates safely for a tiny list
            key={`d-${p.url}-${i}`}
            type="button"
            onClick={() => openLightbox(i)}
            aria-label={`View ${productTitle} — photo ${i + 1} of ${photos.length}`}
            className="group border-mist bg-paper relative aspect-[4/5] overflow-hidden rounded-card border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
          >
            <Image
              src={p.url}
              alt={p.alt || `${productTitle} — photo ${i + 1}`}
              fill
              sizes="(min-width: 1280px) 720px, 58vw"
              priority={i === 0}
              className="object-cover transition-transform duration-500 group-hover:scale-[1.01]"
            />
          </button>
        ))}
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
        <div className="snap-x snap-mandatory -mx-6 flex w-full snap-always gap-2 overflow-x-auto px-6 pb-2">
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
                className="object-cover"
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
          <div
            className="mt-3 flex items-center justify-center gap-1.5"
            aria-hidden
            role="presentation"
          >
            {photos.map((_, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: stable position indicator
                key={`gdot-${i}`}
                className="bg-mist h-1.5 w-1.5 rounded-pill"
              />
            ))}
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
