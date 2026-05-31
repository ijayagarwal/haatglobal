"use client";

/**
 * <ProductLightbox /> — full-screen image viewer for the product page.
 *
 * Native-app expectation: tap a product photo → it opens edge-to-edge,
 * the buyer swipes between photos, taps Close (or anywhere outside the
 * image) to dismiss. The product-page gallery itself stays a quiet
 * editorial surface; the lightbox is where buyers go to inspect.
 *
 * Built on Radix Dialog so focus trap + ESC dismiss + outside-click
 * close + inert background all come for free. The Sheet primitive is
 * tuned for slide-overs from an edge; this surface wants the entire
 * viewport, so we use the underlying DialogPrimitive directly with our
 * own animation classes.
 *
 * Mobile pattern:
 *   • Backdrop is ink (not the default mist) so the photo carries the
 *     surface — no editorial chrome competes.
 *   • Photos render in a horizontal scroll-snap row. CSS handles the
 *     swipe gesture natively — no JS gesture handler, no library; same
 *     pattern as the in-page mobile carousel, just full-bleed.
 *   • Open-at-index is honoured by an effect that scrolls the snap row
 *     to that child on mount; subsequent swipes update an `activeIndex`
 *     state on a scroll listener so the counter at the top stays honest.
 *   • Safe-area: pt-safe under the counter so the close button isn't
 *     under the notch; pb-safe at the bottom so swipe gestures along
 *     the home-indicator strip stay reliable on iOS.
 *
 * Desktop pattern: same surface. With a single image visible at a time
 * and the gallery already being a vertical stack at md+, the lightbox
 * is less critical there, but the same swipe-row works (keyboard arrow
 * support is the obvious follow-up — see backlog).
 *
 * Zoom: deliberately not wired here. Pinch-to-zoom on iOS Safari works
 * out-of-the-box when the image is its own layer and Radix Dialog
 * doesn't trap the multi-touch sequence; Android Chrome respects the
 * page's `viewport` meta. Adding our own pinch handler would fight the
 * browser default and we'd lose more than we'd gain. Double-tap zoom +
 * a dedicated lens follow in a later stretch if buyers ask.
 */

import { X } from "@phosphor-icons/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type LightboxPhoto = { url: string; alt: string };

export function ProductLightbox({
  photos,
  open,
  onOpenChange,
  initialIndex,
  productTitle,
}: {
  photos: LightboxPhoto[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialIndex: number;
  productTitle: string;
}) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  // Land on the tapped photo when the lightbox opens. We do this on the
  // mount of the scroll row (which Radix portal-mounts on open), so a
  // re-open after dismissing snaps back to whichever photo the buyer
  // taps next, not the last one they viewed.
  useEffect(() => {
    if (!open) return;
    setActiveIndex(initialIndex);
    const row = rowRef.current;
    if (!row) return;
    const child = row.children[initialIndex] as HTMLElement | undefined;
    if (child) {
      // jump (not smooth) — the lightbox has just appeared; the buyer
      // hasn't seen the first photo so there's nothing to animate from.
      row.scrollTo({ left: child.offsetLeft, behavior: "auto" });
    }
  }, [open, initialIndex]);

  // Track which photo is centred so the counter stays in sync as the
  // buyer swipes. Throttle via rAF so we don't thrash on momentum scroll.
  useEffect(() => {
    if (!open) return;
    const row = rowRef.current;
    if (!row) return;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const i = Math.round(row.scrollLeft / row.clientWidth);
        // Clamp to the valid range — momentum overshoot at the edges
        // can briefly produce out-of-bounds values.
        setActiveIndex(Math.min(Math.max(i, 0), photos.length - 1));
      });
    };
    row.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      row.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [open, photos.length]);

  if (photos.length === 0) return null;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            "fixed inset-0 z-50 bg-ink/95",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0",
            "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
          )}
        />
        <DialogPrimitive.Content
          aria-label={`${productTitle} — photo viewer`}
          className={cn(
            "fixed inset-0 z-50 flex flex-col",
            "data-[state=open]:animate-in data-[state=open]:fade-in-0",
            "data-[state=closed]:animate-out data-[state=closed]:fade-out-0",
          )}
        >
          {/* Top bar — counter + close. Safe-area inset so the close
              button stays clear of the iPhone notch. */}
          <div className="pt-safe ps-safe pe-safe relative z-10 flex items-center justify-between bg-gradient-to-b from-ink/60 to-transparent px-4 pt-3 pb-6">
            <p className="text-paper text-caption font-mono tabular-nums" aria-live="polite">
              {activeIndex + 1} / {photos.length}
            </p>
            <DialogPrimitive.Close
              aria-label="Close photo viewer"
              className="text-paper hover:bg-paper/10 -me-2 inline-flex h-11 w-11 items-center justify-center rounded-input focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-paper"
            >
              <X size={24} weight="regular" />
            </DialogPrimitive.Close>
          </div>

          {/* Hidden title for screen readers — DialogPrimitive requires
              an accessible name; the visual surface is the photos
              themselves. */}
          <DialogPrimitive.Title className="sr-only">
            {productTitle} — photo viewer
          </DialogPrimitive.Title>

          {/* Scroll-snap row of photos. flex-1 takes the remaining
              vertical space between top bar + bottom dots. */}
          <div
            ref={rowRef}
            className="snap-x snap-mandatory flex w-full flex-1 snap-always overflow-x-auto overflow-y-hidden"
          >
            {photos.map((p, i) => (
              <figure
                // biome-ignore lint/suspicious/noArrayIndexKey: tiny list, photo URLs may repeat during draft churn — index disambiguates safely
                key={`lb-${p.url}-${i}`}
                className="relative flex h-full w-full shrink-0 snap-center items-center justify-center px-4"
              >
                {/* `relative` + `fill` lets us cover/contain inside an
                    intrinsic-aspect-ratio wrapper. We use `object-contain`
                    so portrait + landscape sources both fit without
                    cropping — the lightbox is for inspection, not crop
                    decisions. */}
                <div className="relative h-full w-full">
                  <Image
                    src={p.url}
                    alt={p.alt || `${productTitle} — photo ${i + 1}`}
                    fill
                    sizes="100vw"
                    className="object-contain"
                    priority={i === initialIndex}
                  />
                </div>
              </figure>
            ))}
          </div>

          {/* Bottom dots — quiet progress indicator across all photos.
              On a single-image listing we hide the row to keep the
              surface honest. Safe-area inset so the dots clear the
              iPhone home indicator. */}
          {photos.length > 1 && (
            <div className="pb-safe relative z-10 flex items-center justify-center gap-2 bg-gradient-to-t from-ink/60 to-transparent px-4 pt-6 pb-3">
              {photos.map((_, i) => (
                <span
                  // biome-ignore lint/suspicious/noArrayIndexKey: dots index identifies position; stable for a fixed list
                  key={`dot-${i}`}
                  aria-hidden
                  className={cn(
                    "h-1.5 rounded-pill transition-all duration-200",
                    i === activeIndex ? "bg-paper w-6" : "bg-paper/40 w-1.5",
                  )}
                />
              ))}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
