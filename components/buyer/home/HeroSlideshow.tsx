"use client";

/**
 * <HeroSlideshow /> — the admin-managed homepage hero.
 *
 * Replaces a hero that was hardcoded to one headline over one fixed
 * collection. Slides are rows in `hero_slides`, so the banner changes with
 * the season or a campaign without a deploy, and can carry video as well as
 * stills.
 *
 * Behaviour worth knowing:
 *   • Autoplay is suppressed entirely under prefers-reduced-motion — an
 *     auto-advancing banner is exactly what that setting is asking us not to
 *     do. The slides stay reachable via the controls.
 *   • Pointer-over and keyboard focus pause it. A carousel that moves while
 *     you're reading it is the classic complaint, and someone tabbing into
 *     a CTA must not have it slide out from under them.
 *   • A video slide advances when the clip ends rather than on the shared
 *     timer, so clips are never cut off mid-way.
 *   • Only the active slide is in the accessibility tree; the rest are
 *     inert, so a screen reader doesn't read four headlines at once.
 */

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

const HERO_SIZES = "(min-width: 1280px) 1280px, 100vw";
const SLIDE_MS = 6000;

export type HeroSlideView = {
  id: string;
  kind: "image" | "video";
  mediaUrl: string;
  posterUrl: string | null;
  alt: string | null;
  kicker: string | null;
  headline: string;
  subhead: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
};

export function HeroSlideshow({ slides }: { slides: HeroSlideView[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const count = slides.length;
  const go = useCallback(
    (next: number) => {
      if (count === 0) return;
      // Modulo twice so a negative index (prev from slide 0) wraps to the end.
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  const current = slides[index];

  // Timer drives image slides only — a video slide advances on its own
  // `ended` event so the clip is never truncated.
  useEffect(() => {
    if (count <= 1 || paused || reducedMotion) return;
    if (current?.kind === "video") return;
    const t = setTimeout(() => go(index + 1), SLIDE_MS);
    return () => clearTimeout(t);
  }, [index, paused, reducedMotion, count, current?.kind, go]);

  // Restart the clip whenever a video slide becomes active — otherwise
  // looping back to it shows a frozen last frame.
  useEffect(() => {
    if (current?.kind !== "video") return;
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = 0;
    // Autoplay can be refused (data saver, low power). Nothing to do about
    // it — the poster stays up and the timer below still advances.
    void el.play().catch(() => {});
  }, [current?.kind]);

  // A video that can't play would otherwise park the carousel forever.
  useEffect(() => {
    if (current?.kind !== "video" || count <= 1 || paused || reducedMotion) return;
    const el = videoRef.current;
    const fallback = setTimeout(() => {
      if (el && el.paused) go(index + 1);
    }, SLIDE_MS * 2);
    return () => clearTimeout(fallback);
  }, [index, current?.kind, count, paused, reducedMotion, go]);

  if (!current) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured"
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="relative isolate min-h-[520px] overflow-hidden md:min-h-[640px]">
        {slides.map((slide, i) => {
          const active = i === index;
          return (
            <div
              key={slide.id}
              // inert keeps off-screen slides out of the a11y tree AND out of
              // the tab order, so a hidden CTA can't be focused.
              inert={!active}
              aria-hidden={!active}
              className={`absolute inset-0 transition-opacity duration-700 ease-[var(--ease-signature)] ${
                active ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              {slide.kind === "video" ? (
                <video
                  ref={active ? videoRef : undefined}
                  src={slide.mediaUrl}
                  poster={slide.posterUrl ?? undefined}
                  muted
                  playsInline
                  // Muted + playsInline are what let mobile browsers start a
                  // clip at all; without both, iOS refuses outright.
                  autoPlay={active && !reducedMotion}
                  onEnded={() => {
                    if (!paused && !reducedMotion) go(index + 1);
                  }}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <Image
                  src={slide.mediaUrl}
                  alt={slide.alt ?? ""}
                  fill
                  priority={i === 0}
                  sizes={HERO_SIZES}
                  className="object-cover"
                />
              )}
              {/* Ink scrim — the type sits on photography we don't control,
                  so contrast can't be left to whatever the image happens to
                  be. Heavier at the bottom where the copy lives. */}
              <div
                aria-hidden
                className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/35 to-ink/10"
              />
            </div>
          );
        })}

        <div className="relative mx-auto flex min-h-[520px] max-w-[1280px] flex-col justify-end px-6 pb-16 md:min-h-[640px] md:px-8 md:pb-20">
          <div className="max-w-2xl">
            {current.kicker && (
              <p className="text-label text-paper/80 mb-3 uppercase tracking-[2px]">
                {current.kicker}
              </p>
            )}
            <h1 className="font-serif text-paper text-h1 md:text-display leading-[1.05] tracking-[-1px]">
              {current.headline}
            </h1>
            {current.subhead && (
              <p className="text-paper/85 mt-4 max-w-xl font-serif text-[17px] italic leading-snug md:text-[20px]">
                {current.subhead}
              </p>
            )}
            {current.ctaHref && current.ctaLabel && (
              <div className="mt-7 md:mt-8">
                <Button asChild size="lg">
                  <Link href={current.ctaHref}>{current.ctaLabel}</Link>
                </Button>
              </div>
            )}
          </div>

          {count > 1 && (
            <div className="mt-8 flex items-center gap-3">
              <button
                type="button"
                onClick={() => go(index - 1)}
                aria-label="Previous slide"
                className="border-paper/40 text-paper hover:bg-paper hover:text-ink inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-pill border backdrop-blur-sm transition-[background-color,color,transform] duration-150 active:scale-[0.95]"
              >
                <CaretLeft size={16} weight="bold" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => go(index + 1)}
                aria-label="Next slide"
                className="border-paper/40 text-paper hover:bg-paper hover:text-ink inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-pill border backdrop-blur-sm transition-[background-color,color,transform] duration-150 active:scale-[0.95]"
              >
                <CaretRight size={16} weight="bold" aria-hidden />
              </button>

              <ul className="ms-2 flex items-center gap-2">
                {slides.map((slide, i) => (
                  <li key={slide.id}>
                    <button
                      type="button"
                      onClick={() => go(i)}
                      aria-label={`Go to slide ${i + 1}: ${slide.headline}`}
                      aria-current={i === index ? "true" : undefined}
                      className={`block h-1.5 rounded-pill transition-[width,background-color] duration-300 ease-[var(--ease-signature)] ${
                        i === index ? "bg-paper w-8" : "bg-paper/40 hover:bg-paper/70 w-3"
                      }`}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Announce slide changes without moving focus. */}
      <p aria-live="polite" className="sr-only">
        {`Slide ${index + 1} of ${count}: ${current.headline}`}
      </p>
    </section>
  );
}
