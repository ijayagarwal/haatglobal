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
 * How a slide's link is reachable.
 *   button — only the CTA navigates (the default; safest, since a stray tap
 *            on a big banner shouldn't move the page)
 *   media  — the whole image/video is clickable as well
 */
export const heroLinkModeEnum = pgEnum("hero_link_mode", ["button", "media"]);

/**
 * How a slide's media fills the banner.
 *   cover   — fill the frame, cropping the overflow. Best for a photo shot
 *             wide, where losing the edges costs nothing.
 *   contain — show the WHOLE asset, letterboxed against a blurred copy of
 *             itself. The safe choice for anything with text baked in, or a
 *             poster/portrait crop that cover would decapitate.
 */
export const heroFitEnum = pgEnum("hero_fit", ["cover", "contain"]);

/**
 * How haat is connected to the organisation on a recognition logo.
 *
 * This is a required choice, not decoration. A wall of logos with no label
 * implies endorsement from every one of them; naming the actual relationship
 * is both clearer to a buyer and the honest claim to be making.
 *
 * The live set describes what these organisations actually did for haat:
 * gave a grant, backed or supported the company, or featured it. The first
 * two values ("part_of", "built_with") are legacy — Postgres can't drop an
 * enum value once rows may reference it, so they stay declared but are no
 * longer offered in the admin picker, and migration 0054 remapped every
 * existing row off them.
 */
export const recognitionGroupEnum = pgEnum("recognition_group", [
  // Legacy — retained only because a pgEnum value cannot be removed.
  "part_of",
  "built_with",
  // Live set.
  "grant_from",
  "supported_by",
  "backed_by",
  "featured_in",
]);

export const heroSlides = pgTable(
  "hero_slides",
  {
    id: primaryId(),
    kind: heroSlideKindEnum("kind").notNull().default("image"),
    /** Image or video URL. Video should be a short, silent, looping clip. */
    mediaUrl: text("media_url").notNull(),
    /**
     * Optional phone-specific asset. One file genuinely cannot serve both a
     * wide desktop band and a tall phone screen when the subject fills the
     * frame — cropping to the middle loses the sides on one and the top and
     * bottom on the other. When set, this is used below the md breakpoint.
     */
    mobileMediaUrl: text("mobile_media_url"),

    /** cover (fill + crop) or contain (whole asset, letterboxed). */
    fit: heroFitEnum("fit").notNull().default("cover"),
    /**
     * Where the subject sits, as percentages, driving CSS object-position.
     * 50/50 is dead centre. This is what stops `cover` cropping a subject
     * out of frame: a face at the top of a tall photo needs focalY near 0,
     * not the geometric middle.
     */
    focalX: integer("focal_x").notNull().default(50),
    focalY: integer("focal_y").notNull().default(50),

    /**
     * Intrinsic pixel size of the asset, read in the browser at upload.
     * Without it the frame cannot know the image is a 2.4:1 banner, so it
     * imposes its own portrait box on a phone and crops two thirds of the
     * width away. With it, a "show the whole image" slide can size the frame
     * to the artwork instead of the other way round.
     */
    mediaWidth: integer("media_width"),
    mediaHeight: integer("media_height"),

    /**
     * Paint the kicker/headline/subhead/CTA over the media. Off for artwork
     * that already carries its own wording — a designed banner plus our
     * overlay prints the same words twice.
     */
    showOverlay: boolean("show_overlay").notNull().default(true),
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
    /** Whether the whole media is clickable, or only the button. */
    linkMode: heroLinkModeEnum("link_mode").notNull().default("button"),

    /** How long this slide holds before advancing, in milliseconds. Per
     *  slide rather than global so a wordy slide can sit longer than a
     *  purely visual one. Ignored for video, which runs to its own end. */
    durationMs: integer("duration_ms").notNull().default(6000),

    /** Video only. When false the clip is hard-muted with no control. When
     *  true the viewer gets an unmute button — but playback still STARTS
     *  muted, because browsers refuse to autoplay audio and a banner that
     *  makes noise unprompted is hostile. */
    allowAudio: boolean("allow_audio").notNull().default(false),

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
    group: recognitionGroupEnum("group").notNull().default("supported_by"),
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
