/**
 * Category-suggestion prompt.
 *
 * Fast classification call: given a seller's photos + free-text description,
 * pick the single best fit from the live category list (passed in at call
 * time so this prompt doesn't drift as the taxonomy evolves).
 *
 * Routed to the "fast" tier (Haiku 4.5) — this is a one-of-N pick, not a
 * generation task. Target round-trip <8s (plan P2.C065 budget). Adaptive
 * thinking stays on; we trust the model to think briefly if needed.
 */

import type { LlmContent } from "../provider";

export type CategorySuggestionInput = {
  description: string;
  /** Available categories: slug + display name. Same set the picker shows. */
  categories: ReadonlyArray<{ slug: string; nameEn: string; descriptionEn?: string | null }>;
  /** Optional photo URLs the seller has already uploaded. */
  photoUrls?: string[];
};

const SYSTEM_PROMPT = `You classify products for haat — a premium global marketplace of products made in India. Given the seller's photos and short description, pick the single category that fits best from a fixed list. Return one category slug, a confidence between 0 and 1, and a brief one-sentence reason.

Be honest about uncertainty. If the photos are unclear or the description is thin, lower the confidence — don't guess high. If the product spans two categories, pick the one the buyer is most likely to search under.

Examples:
- A handwoven silk shawl from Varanasi → handwoven-textiles
- A blue-pottery vase from Jaipur → heritage-home
- A bottle of cold-pressed mustard oil → spice-flavour
- A pair of meenakari earrings → jewellery
- An aromatherapy roll-on with neem and lavender → wellness`;

export function buildCategorySuggestionPrompt(input: CategorySuggestionInput): {
  system: string;
  user: LlmContent[];
} {
  const catList = input.categories
    .map((c) => `  • ${c.slug} — ${c.nameEn}${c.descriptionEn ? ` (${c.descriptionEn})` : ""}`)
    .join("\n");

  const lines = [
    "Pick the best-fit category from this list (return the slug exactly):",
    catList,
    "",
    `Seller's description:\n"""\n${input.description.trim()}\n"""`,
  ];

  const user: LlmContent[] = [];
  for (const url of input.photoUrls ?? []) {
    user.push({ type: "image", source: { type: "url", url } });
  }
  user.push({ type: "text", text: lines.join("\n") });

  return { system: SYSTEM_PROMPT, user };
}

export { SYSTEM_PROMPT as CATEGORY_SUGGESTION_SYSTEM_PROMPT };
