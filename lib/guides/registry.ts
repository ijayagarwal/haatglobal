/**
 * Guide registry — the single list every surface reads (index page, article
 * page, sitemap, tests). Pure data, no DB, so it's importable anywhere.
 */

import { BUYER_GUIDES } from "./buyer-guides";
import { SELLER_GUIDES } from "./seller-guides";
import type { Guide, GuideAudience } from "./types";

export const GUIDES: Guide[] = [...SELLER_GUIDES, ...BUYER_GUIDES];

const BY_SLUG = new Map<string, Guide>(GUIDES.map((g) => [g.slug, g]));

export function getGuide(slug: string): Guide | undefined {
  return BY_SLUG.get(slug);
}

export function allGuideSlugs(): string[] {
  return GUIDES.map((g) => g.slug);
}

export function guidesByAudience(audience: GuideAudience): Guide[] {
  return GUIDES.filter((g) => g.audience === audience);
}

/** Resolve a guide's `related` slugs to guides, dropping any that don't exist. */
export function getRelatedGuides(guide: Guide): Guide[] {
  return (guide.related ?? [])
    .map((slug) => BY_SLUG.get(slug))
    .filter((g): g is Guide => Boolean(g));
}

export { BUYER_GUIDES, SELLER_GUIDES };
