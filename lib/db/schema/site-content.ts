/**
 * hero_slides + recognition_logos — the homepage surfaces an admin edits.
 *
 * Both were hardcoded: the hero was one fixed headline over one fixed
 * collection, and there was no recognition strip at all. Neither can live in
 * code — the hero changes with the season and the campaign, and the
 * recognition row grows every time a programme or partner is added. A deploy
 * per change is the wrong shape for content that moves weekly.
 *
 * Media is referenced by URL rather than uploaded into a new bucket: the
 * seller photo pipeline already handles hosted assets, and committed files
 * under /public cover the logos we ship with.
 */

import { boolean, index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";

export const heroSlideKindEnum = pgEnum("hero_slide_kind", ["image", "video"]);

/**
 * How haat is connected to the organisation on a recognition logo.
 *
 * This is a required choice, not decoration. A wall of logos with no label
 * implies endorsement from every one of them; naming the actual relationship
 * ("Built with" vs "Backed by") is both clearer to a buyer and the honest
 * claim to be making.
 */
export const recognitionGroupEnum = pgEnum("recognition_group", [
  "backed_by",
  "part_of",
  "built_with",
  "featured_in",
]);

export const heroSlides = pgTable(
  "hero_slides",
  {
    id: primaryId(),
    kind: heroSlideKindEnum("kind").notNull().default("image"),
    /** Image or video URL. Video should be a short, silent, looping clip. */
    mediaUrl: text("media_url").notNull(),
    /** First frame for a video — shown while it loads, and to anyone on a
     *  connection or setting where the video never plays. */
    posterUrl: text("poster_url"),
    /** Alt text for an image slide; ignored for video (decorative). */
    alt: text("alt"),

    kicker: text("kicker"),
    headline: text("headline").notNull(),
    subhead: text("subhead"),
    ctaLabel: text("cta_label"),
    ctaHref: text("cta_href"),

    /** Scheduling — a slide can be staged ahead of a campaign going live. */
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),

    position: integer("position").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("hero_slides_active_position_idx").on(t.active, t.position)],
);

export const recognitionLogos = pgTable(
  "recognition_logos",
  {
    id: primaryId(),
    /** Organisation name — also the image's alt text. */
    name: text("name").notNull(),
    /** Committed path under /public or an external https URL. */
    logoUrl: text("logo_url").notNull(),
    /** Optional outbound link (their site, the programme page, the article). */
    href: text("href"),
    group: recognitionGroupEnum("group").notNull().default("built_with"),
    position: integer("position").notNull().default(0),
    active: boolean("active").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("recognition_logos_active_position_idx").on(t.active, t.position)],
);

export type HeroSlide = typeof heroSlides.$inferSelect;
export type NewHeroSlide = typeof heroSlides.$inferInsert;
export type RecognitionLogo = typeof recognitionLogos.$inferSelect;
export type NewRecognitionLogo = typeof recognitionLogos.$inferInsert;
