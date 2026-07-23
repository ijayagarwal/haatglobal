/**
 * Custom-category normalisation prompt.
 *
 * Role-play: the model acts as haat's taxonomy curator. Given the seller's
 * free-text category (plus their description + photos for context) and the
 * curated category list, it (1) cleans the label into a buyer-facing name
 * and (2) judges whether the product actually belongs under a curated
 * category — routing it there when it does, keeping it custom when it's
 * genuinely outside the taxonomy (India's catalogue is wide: hand tools,
 * brassware, tech accessories, ...).
 *
 * Fast tier — this is a normalise-and-classify call, not generation.
 */

import type { LlmContent } from "../provider";

export type CustomCategoryInput = {
  /** What the seller typed as their category. */
  rawLabel: string;
  /** The product description, for disambiguation. */
  description?: string | null;
  /** Curated categories: slug + display name (+ optional blurb). */
  categories: ReadonlyArray<{ slug: string; nameEn: string; descriptionEn?: string | null }>;
  /** Optional photo URLs already on the draft. */
  photoUrls?: string[];
};

const SYSTEM_PROMPT = `You are the taxonomy curator for haat — a premium global marketplace of products made in India. A seller has typed their own category because they didn't find a fit in our curated list. Your job:

1. Normalise their text into a clean, buyer-facing category label. Fix casing and spelling, drop filler ("stuff", "items", "misc"), and keep it short (1–3 words, Title Case). Examples: "brassware stuff" → "Brassware"; "hand-tools" → "Hand Tools"; "home decor items" → "Home Decor".

2. Decide whether the product genuinely belongs under one of our curated categories after all. Sellers often type a custom label just because they didn't spot the right one. Pick the single closest curated category (always return one, even if the fit is loose). Set fitsCurated = true ONLY when that category is a real, honest home a buyer would expect to find this under — not a vague "close enough". When the craft truly sits outside the taxonomy, set fitsCurated = false and we keep it under your normalised label.

Be conservative: a wrong forced-fit hides the product from the buyers searching for it. When unsure, keep it custom (fitsCurated = false) and lower your confidence.`;

export function buildCustomCategoryPrompt(input: CustomCategoryInput): {
  system: string;
  user: LlmContent[];
} {
  const catList = input.categories
    .map((c) => `  • ${c.slug} — ${c.nameEn}${c.descriptionEn ? ` (${c.descriptionEn})` : ""}`)
    .join("\n");

  const lines = [
    "Curated categories (return the nearest slug exactly):",
    catList,
    "",
    `Seller's typed category:\n"""\n${input.rawLabel.trim()}\n"""`,
  ];
  if (input.description?.trim()) {
    lines.push("", `Product description:\n"""\n${input.description.trim()}\n"""`);
  }

  const user: LlmContent[] = [];
  for (const url of input.photoUrls ?? []) {
    user.push({ type: "image", source: { type: "url", url } });
  }
  user.push({ type: "text", text: lines.join("\n") });

  return { system: SYSTEM_PROMPT, user };
}

export { SYSTEM_PROMPT as CUSTOM_CATEGORY_SYSTEM_PROMPT };
