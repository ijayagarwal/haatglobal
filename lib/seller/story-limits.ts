/**
 * Limits for the seller story editor.
 *
 * These live outside lib/seller/story-actions.ts because that file carries
 * "use server", and Next.js allows a "use server" module to export async
 * functions and nothing else. Exporting a plain const from one does not merely
 * fail on that line: the module's entire export list is discarded, so every
 * other import from it — saveStoryDetails, setStoryPublished, all of it —
 * resolves to nothing and the build collapses.
 *
 * Neither `tsc --noEmit` nor Vitest enforces that rule; only `next build`
 * does. This file is the shape a shared constant has to take.
 */

/**
 * How many workshop videos one story can carry.
 *
 * Multiple is the point — one clip of the loom, one of the dyeing, one of the
 * finishing — but a story page that autoloads a dozen clips is unusable on
 * the mobile connections most of these sellers' buyers are on.
 */
export const MAX_STORY_VIDEOS = 6;

/** Workshop photos per story. The first is the hero on the public page. */
export const MAX_STORY_PHOTOS = 8;
