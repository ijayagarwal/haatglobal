import "server-only";

/**
 * Reads for the admin-managed homepage surfaces.
 *
 * Both queries filter to what a visitor should actually see right now —
 * active, and inside any scheduled window — so the page never has to
 * re-filter and a staged campaign can't leak early.
 */

import { and, asc, eq, gte, isNull, lte, or } from "drizzle-orm";
import type { HeroSlideView } from "@/components/buyer/home/HeroSlideshow";
import { db } from "@/lib/db/client";
import { heroSlides, type RecognitionLogo, recognitionLogos } from "@/lib/db/schema";

/** Live hero slides, in admin order. Empty array → the static hero shows. */
export async function loadHeroSlides(): Promise<HeroSlideView[]> {
  const now = new Date();
  const rows = await db
    .select({
      id: heroSlides.id,
      kind: heroSlides.kind,
      mediaUrl: heroSlides.mediaUrl,
      mobileMediaUrl: heroSlides.mobileMediaUrl,
      posterUrl: heroSlides.posterUrl,
      alt: heroSlides.alt,
      kicker: heroSlides.kicker,
      headline: heroSlides.headline,
      subhead: heroSlides.subhead,
      ctaLabel: heroSlides.ctaLabel,
      ctaHref: heroSlides.ctaHref,
      linkMode: heroSlides.linkMode,
      durationMs: heroSlides.durationMs,
      allowAudio: heroSlides.allowAudio,
      fit: heroSlides.fit,
      focalX: heroSlides.focalX,
      focalY: heroSlides.focalY,
      mediaWidth: heroSlides.mediaWidth,
      mediaHeight: heroSlides.mediaHeight,
      showOverlay: heroSlides.showOverlay,
    })
    .from(heroSlides)
    .where(
      and(
        eq(heroSlides.active, true),
        // A null bound means "no limit on that side".
        or(isNull(heroSlides.startsAt), lte(heroSlides.startsAt, now)),
        or(isNull(heroSlides.endsAt), gte(heroSlides.endsAt, now)),
      ),
    )
    .orderBy(asc(heroSlides.position), asc(heroSlides.createdAt));
  return rows;
}

/** Active recognition logos, in admin order. */
export async function loadRecognitionLogos(): Promise<RecognitionLogo[]> {
  return db
    .select()
    .from(recognitionLogos)
    .where(eq(recognitionLogos.active, true))
    .orderBy(asc(recognitionLogos.position), asc(recognitionLogos.name));
}
