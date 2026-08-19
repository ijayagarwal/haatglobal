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

const HERO_SIZES = "100vw";

/**
 * Two framing strategies, because a hero has two jobs.
 *
 * COVER — a photographic hero, where the FRAME is fixed and the photo fills
 * it. The breakpoint heights give a tall panel on a phone and a wide band on
 * a desktop; the focal point steers what survives the crop.
 *
 * CONTAIN — a DESIGNED banner, where the ARTWORK is fixed and the frame must
 * follow it. Forcing such a banner into the cover box is what produced the
 * reported bug: a 2.4:1 banner in a 390x440 phone box scales to 1056px wide,
 * so only 37% of its width shows and 31% is cut from each side — enough to
 * slice "National" down to "onal". Given the asset's intrinsic size we set
 * the frame's aspect-ratio to the artwork instead, so the whole thing is
 * visible at every width with neither crop nor letterbox. Short on a phone,
 * which is exactly how a designed banner should behave.
 *
 * svh (not vh) keeps mobile browser chrome from pushing the hero out of view.
 */
const COVER_FRAME =
  "relative min-h-[440px] sm:min-h-[520px] md:min-h-[600px] lg:min-h-[660px] max-h-[86svh]";
/** Floors a very wide banner so it can't become an unreadable strip. */
const CONTAIN_FRAME = "relative w-full min-h-[180px] max-h-[86svh]";

/** True when the slide is framed to its own artwork rather than to the box. */
function usesNaturalFrame(slide: HeroSlideView | undefined): boolean {
  return Boolean(slide && slide.fit === "contain" && slide.mediaWidth && slide.mediaHeight);
}

export type HeroSlideView = {
  id: string;
  kind: "image" | "video";
  mediaUrl: string;
  mobileMediaUrl: string | null;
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
  fit: "cover" | "contain";
  focalX: number;
  focalY: number;
  mediaWidth: number | null;
  mediaHeight: number | null;
  showOverlay: boolean;
};

/**
 * The media layer for one slide.
 *
 * Why this needs to be more than `object-cover object-center`:
 *
 *   • `cover` scales the asset until it fills the box and throws away the
 *     overflow, anchored wherever object-position says. At `center`, a tall
 *     photo in a wide desktop band loses its top and bottom, a wide banner
 *     on a phone loses both sides, and any subject that isn't dead centre is
 *     the first thing cropped. That's the "image goes out of the frame"
 *     report. The focal point moves the anchor so the subject survives.
 *   • `contain` fits the WHOLE asset inside the box and letterboxes the
 *     remainder. Nothing is ever cropped — the right answer for artwork or
 *     anything with text baked in. The gaps are filled with a blurred,
 *     over-scaled copy of the same image so the letterboxing reads as
 *     deliberate rather than broken.
 *   • A separate phone asset wins outright when one file genuinely can't
 *     serve a wide band and a tall screen.
 */
function SlideMedia({
  slide,
  active,
  priority,
  muted,
  reducedMotion,
  paused,
  onEnded,
  videoRef,
}: {
  slide: HeroSlideView;
  active: boolean;
  priority: boolean;
  muted: boolean;
  reducedMotion: boolean;
  paused: boolean;
  onEnded: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
}) {
  const objectPosition = `${clampPct(slide.focalX)}% ${clampPct(slide.focalY)}%`;
  const isContain = slide.fit === "contain";

  if (slide.kind === "video") {
    return (
      <video
        ref={active ? videoRef : undefined}
        src={slide.mediaUrl}
        poster={slide.posterUrl ?? undefined}
        muted={muted}
        playsInline
        // Muted + playsInline are what let mobile browsers start a clip at
        // all; without both, iOS refuses outright.
        autoPlay={active && !reducedMotion}
        preload="metadata"
        onEnded={() => {
          if (!paused && !reducedMotion) onEnded();
        }}
        style={{ objectPosition }}
        className={`absolute inset-0 h-full w-full ${isContain ? "object-contain" : "object-cover"}`}
      />
    );
  }

  const desktopSrc = slide.mediaUrl;
  const objectFit = isContain ? "object-contain" : "object-cover";
  // Only art-direct when a phone-specific asset actually exists. Rendering
  // two <Image>s unconditionally would download BOTH on every device —
  // display:none does not cancel a fetch — and `priority` on each emits a
  // preload link, so the common single-asset slide would pay twice for
  // nothing. The custom loader serves full-size originals, so that cost is
  // the whole file, not a thumbnail.
  const hasArtDirection = Boolean(slide.mobileMediaUrl && slide.mobileMediaUrl !== desktopSrc);

  return (
    <>
      {/* Blurred backdrop fills the letterbox in contain mode. Scaled past
          the edges so the blur has no border of its own. Never `priority`:
          it's decoration, and preloading it would compete with the real
          image for the LCP. */}
      {isContain && (
        <Image
          src={desktopSrc}
          alt=""
          aria-hidden
          fill
          sizes={HERO_SIZES}
          className="scale-110 object-cover blur-2xl"
        />
      )}

      {hasArtDirection ? (
        <>
          {/* Two sources is inherent to art direction without <picture>.
              Only the desktop one preloads; the phone variant loads eagerly
              without claiming preload priority. */}
          <Image
            src={slide.mobileMediaUrl as string}
            alt={slide.alt ?? ""}
            fill
            loading={priority ? "eager" : "lazy"}
            sizes={HERO_SIZES}
            style={{ objectPosition }}
            className={`md:hidden ${objectFit}`}
          />
          <Image
            src={desktopSrc}
            alt={slide.alt ?? ""}
            fill
            priority={priority}
            sizes={HERO_SIZES}
            style={{ objectPosition }}
            className={`hidden md:block ${objectFit}`}
          />
        </>
      ) : (
        <Image
          src={desktopSrc}
          alt={slide.alt ?? ""}
          fill
          priority={priority}
          sizes={HERO_SIZES}
          style={{ objectPosition }}
          className={objectFit}
        />
      )}
    </>
  );
}

/** Focal percentages come from an admin form, so clamp before trusting them. */
function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 50;
  return Math.min(100, Math.max(0, Math.round(n)));
}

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

  // The frame follows the artwork only when the admin asked to see all of
  // it AND we know its intrinsic size. Everything else keeps the fixed
  // photographic box.
  const naturalFrame = usesNaturalFrame(current);
  const frameClass = naturalFrame ? CONTAIN_FRAME : COVER_FRAME;
  const frameStyle = naturalFrame
    ? { aspectRatio: `${current.mediaWidth} / ${current.mediaHeight}` }
    : undefined;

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
      <div className={`${frameClass} isolate overflow-hidden`} style={frameStyle}>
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
              <SlideMedia
                slide={slide}
                active={active}
                priority={i === 0}
                muted={muted}
                reducedMotion={reducedMotion}
                paused={paused}
                onEnded={() => go(index + 1)}
                videoRef={videoRef}
              />
              {/* Ink scrim — the type sits on photography we don't control,
                  so contrast can't be left to whatever the image happens to
                  be. Heavier at the bottom where the copy lives. Skipped when
                  the slide has no overlay: darkening finished artwork that
                  carries its own wording buys nothing and costs contrast. */}
              {slide.showOverlay && (
                <div
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/35 to-ink/10"
                />
              )}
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
          className={`${frameClass} pointer-events-none z-20 mx-auto flex max-w-[1280px] flex-col justify-end px-6 pb-14 md:px-8 md:pb-20`}
          style={frameStyle}
        >
          {current.showOverlay && (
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
          )}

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
