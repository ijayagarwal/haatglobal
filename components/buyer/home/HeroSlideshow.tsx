"use client";

/**
 * <HeroSlideshow /> — the admin-managed homepage hero.
 *
 * Behaviour worth knowing:
 *   • Autoplay is suppressed entirely under prefers-reduced-motion — an
 *     auto-advancing banner is exactly what that setting asks us not to do.
 *     Every slide stays reachable through the controls.
 *   • Pointer-over and keyboard focus pause it. A carousel that moves while
 *     you're reading is the classic complaint, and someone tabbing to a CTA
 *     must not have it slide out from under them.
 *   • Each slide holds for its own `durationMs`; a video runs to its end
 *     instead, so clips are never cut off mid-way.
 *   • Audio: a clip ALWAYS starts muted — browsers refuse to autoplay sound,
 *     and a banner that makes noise unprompted is hostile. When the admin
 *     enables audio on a slide, the viewer gets an unmute control; the
 *     choice then persists across slides for the rest of the visit.
 *   • Only the active slide is in the accessibility tree and the tab order
 *     (`inert`), so a screen reader doesn't read four headlines at once.
 */

import {
  CaretLeft,
  CaretRight,
  SpeakerSimpleHigh,
  SpeakerSimpleSlash,
} from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

/**
 * The hero is full-bleed, so the browser always needs the widest source —
 * but the rendered box is much shorter on a phone, hence the responsive
 * heights below rather than one fixed aspect ratio. A 16:9 crop that suits a
 * desktop banner leaves a phone showing a letterboxed sliver; taller boxes
 * on small screens keep the subject in frame.
 */
const HERO_SIZES = "100vw";
const FRAME =
  "relative min-h-[440px] sm:min-h-[520px] md:min-h-[600px] lg:min-h-[660px] max-h-[86svh]";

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
  linkMode: "button" | "media";
  durationMs: number;
  allowAudio: boolean;
};

export function HeroSlideshow({ slides }: { slides: HeroSlideView[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  // Starts muted always; only a deliberate viewer action flips it.
  const [muted, setMuted] = useState(true);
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

  // Timer drives image slides; a video advances on its own `ended` event so
  // the clip is never truncated.
  useEffect(() => {
    if (count <= 1 || paused || reducedMotion) return;
    if (current?.kind === "video") return;
    const ms = Math.max(2000, current?.durationMs ?? 6000);
    const t = setTimeout(() => go(index + 1), ms);
    return () => clearTimeout(t);
  }, [index, paused, reducedMotion, count, current?.kind, current?.durationMs, go]);

  // Restart the clip whenever a video slide becomes active — otherwise
  // looping back to it shows a frozen last frame.
  useEffect(() => {
    if (current?.kind !== "video") return;
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = 0;
    // Autoplay can be refused (data saver, low power). Nothing to do about
    // it — the poster stays up and the fallback timer below still advances.
    void el.play().catch(() => {});
  }, [current?.kind]);

  // A video that can't play would otherwise park the carousel forever.
  useEffect(() => {
    if (current?.kind !== "video" || count <= 1 || paused || reducedMotion) return;
    const el = videoRef.current;
    const fallback = setTimeout(
      () => {
        if (el && el.paused) go(index + 1);
      },
      Math.max(4000, current.durationMs ?? 6000) * 2,
    );
    return () => clearTimeout(fallback);
  }, [index, current?.kind, current?.durationMs, count, paused, reducedMotion, go]);

  if (!current) return null;

  const mediaIsLink = current.linkMode === "media" && Boolean(current.ctaHref);
  const audioAvailable = current.kind === "video" && current.allowAudio;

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
      <div className={`${FRAME} isolate overflow-hidden`}>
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
                  muted={muted}
                  playsInline
                  // Muted + playsInline are what let mobile browsers start a
                  // clip at all; without both, iOS refuses outright.
                  autoPlay={active && !reducedMotion}
                  preload="metadata"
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
                  // object-cover + the responsive frame height is what makes
                  // one asset work on both: the box changes shape per device
                  // and the image fills it from the centre.
                  className="absolute inset-0 object-cover object-center"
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

        {/* Whole-media link. A bare overlay anchor rather than wrapping the
            slides, so the controls below stay clickable and the video keeps
            its own event handling. */}
        {mediaIsLink && current.ctaHref && (
          <Link
            href={current.ctaHref}
            aria-label={current.ctaLabel ?? current.headline}
            className="absolute inset-0 z-10"
          />
        )}

        <div
          className={`${FRAME} pointer-events-none z-20 mx-auto flex max-w-[1280px] flex-col justify-end px-6 pb-14 md:px-8 md:pb-20`}
        >
          <div className="pointer-events-auto max-w-2xl">
            {current.kicker && (
              <p className="text-label text-paper/80 mb-3 uppercase tracking-[2px]">
                {current.kicker}
              </p>
            )}
            <h1 className="font-serif text-paper text-h2 sm:text-h1 md:text-display leading-[1.05] tracking-[-1px]">
              {current.headline}
            </h1>
            {current.subhead && (
              <p className="text-paper/85 mt-4 max-w-xl font-serif text-[16px] italic leading-snug sm:text-[17px] md:text-[20px]">
                {current.subhead}
              </p>
            )}
            {current.ctaHref && current.ctaLabel && (
              <div className="mt-6 md:mt-8">
                <Button asChild size="lg">
                  <Link href={current.ctaHref}>{current.ctaLabel}</Link>
                </Button>
              </div>
            )}
          </div>

          {(count > 1 || audioAvailable) && (
            <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-3">
              {count > 1 && (
                <>
                  <RoundControl onClick={() => go(index - 1)} label="Previous slide">
                    <CaretLeft size={16} weight="bold" aria-hidden />
                  </RoundControl>
                  <RoundControl onClick={() => go(index + 1)} label="Next slide">
                    <CaretRight size={16} weight="bold" aria-hidden />
                  </RoundControl>

                  <ul className="ms-1 flex items-center gap-2">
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
                </>
              )}

              {audioAvailable && (
                <RoundControl
                  onClick={() => setMuted((m) => !m)}
                  label={muted ? "Unmute video" : "Mute video"}
                  className="ms-auto"
                >
                  {muted ? (
                    <SpeakerSimpleSlash size={16} weight="bold" aria-hidden />
                  ) : (
                    <SpeakerSimpleHigh size={16} weight="bold" aria-hidden />
                  )}
                </RoundControl>
              )}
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

function RoundControl({
  onClick,
  label,
  children,
  className = "",
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className={`border-paper/40 text-paper hover:bg-paper hover:text-ink inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-pill border backdrop-blur-sm transition-[background-color,color,transform] duration-150 active:scale-[0.95] ${className}`}
    >
      {children}
    </button>
  );
}
