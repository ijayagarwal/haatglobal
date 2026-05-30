/**
 * Pure helper that turns a seller's bio into the short excerpt the
 * ArtisanCard renders on the product page.
 *
 * Split from the component so tests don't import React + Phosphor + Tailwind
 * just to exercise the truncation rules. The component is the single caller.
 *
 * Rules:
 *   • Empty or whitespace-only bios → null (the card hides the excerpt).
 *   • Bios already ≤ 320 chars → returned verbatim.
 *   • Longer bios → cut at the last sentence-ending punctuation inside the
 *     first 320 chars, if any sit past character 200 (so we don't strand a
 *     one-line excerpt that's unrelated to the next paragraph). Otherwise a
 *     hard cut at 320 + ellipsis.
 */

export const ARTISAN_EXCERPT_MAX = 320;

export function makeArtisanExcerpt(bio: string | null): string | null {
  if (!bio) return null;
  const trimmed = bio.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length <= ARTISAN_EXCERPT_MAX) return trimmed;

  const window = trimmed.slice(0, ARTISAN_EXCERPT_MAX);
  const lastStop = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("? "),
    window.lastIndexOf("! "),
  );
  const end = lastStop > 200 ? lastStop + 1 : ARTISAN_EXCERPT_MAX;
  return `${trimmed.slice(0, end).trimEnd()}…`;
}
