import "server-only";

/**
 * Seller-story helpers — slug generation + ensureSellerStorySetup.
 *
 * Slug rules:
 *   • lowercase, hyphen-joined ASCII
 *   • derived from businessName (or "artisan" as a final fallback)
 *   • clipped at 60 characters
 *   • on collision: append -2, -3, … until unique. Linear probing is fine
 *     at MVP scale; we'll move to a hash suffix if we ever see thrashing.
 *
 * ensureSellerStorySetup is the idempotent bridge: if a seller_stories row
 * doesn't exist, create one with a unique slug; otherwise return what's
 * there. Lets the settings page render immediately on first load without
 * needing a separate "create" action.
 */

import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type SellerStory, sellerStories } from "@/lib/db/schema";
import { makeSlugCandidate, SLUG_DEFAULT_FALLBACK, SLUG_MAX_LEN } from "./slug";

export { makeSlugCandidate } from "./slug";

export async function nextAvailableSlug(candidate: string): Promise<string> {
  const base = makeSlugCandidate(candidate);
  let slug = base;
  let n = 2;
  // Bounded probe — well within the candidate length budget.
  while (n < 1000) {
    const [row] = await db
      .select({ id: sellerStories.id })
      .from(sellerStories)
      .where(eq(sellerStories.slug, slug))
      .limit(1);
    if (!row) return slug;
    const suffix = `-${n}`;
    slug = `${base.slice(0, SLUG_MAX_LEN - suffix.length)}${suffix}`;
    n += 1;
  }
  // Astronomically unlikely. Fall back to a random suffix.
  return `${base.slice(0, SLUG_MAX_LEN - 9)}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function ensureSellerStorySetup(
  sellerId: string,
  candidateName: string | null,
): Promise<SellerStory> {
  const existing = await db
    .select()
    .from(sellerStories)
    .where(eq(sellerStories.sellerId, sellerId))
    .limit(1);
  if (existing[0]) return existing[0];

  const slug = await nextAvailableSlug(candidateName ?? SLUG_DEFAULT_FALLBACK);
  const [created] = await db.insert(sellerStories).values({ sellerId, slug }).returning();
  return created;
}
