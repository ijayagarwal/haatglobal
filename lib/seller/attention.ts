import "server-only";

/**
 * "Needs your attention" dashboard query.
 *
 * Three categories, each returning typed items + a count:
 *
 *   • Late packs   — orders past their pack-by date (table lands P3)
 *   • Open reviews — unreplied reviews >24h old (table lands P5)
 *   • Stale story  — seller_stories.story_updated_at > 180 days ago
 *
 * Today only the story-staleness check has data to run against; the others
 * return [] until their tables land. The function shape is the contract,
 * the dashboard component renders whatever's in the array. When the orders
 * + reviews tables exist, we extend this file — not the dashboard.
 */

import { and, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { type Seller, sellerStories } from "@/lib/db/schema";

export type AttentionItem =
  | { kind: "late_pack"; orderNumber: string; sellerActionUrl: string; due: Date }
  | { kind: "open_review"; reviewId: string; productTitle: string; rating: number }
  | { kind: "stale_story"; sellerId: string; lastUpdatedAt: Date };

const STORY_STALE_DAYS = 180;

export async function getAttentionItems(seller: Seller): Promise<AttentionItem[]> {
  const items: AttentionItem[] = [];

  items.push(...(await staleStoryItems(seller)));

  // P3.C056+ will push late packs; P5.C001+ will push open reviews. Slots
  // are deliberately empty for now so the dashboard can render its "All
  // caught up" state without conditional branches.

  return items;
}

async function staleStoryItems(seller: Seller): Promise<AttentionItem[]> {
  if (!seller.storyPublished) return [];

  const threshold = new Date(Date.now() - STORY_STALE_DAYS * 24 * 60 * 60 * 1000);
  const rows = await db
    .select({
      sellerId: sellerStories.sellerId,
      storyUpdatedAt: sellerStories.storyUpdatedAt,
    })
    .from(sellerStories)
    .where(and(eq(sellerStories.sellerId, seller.id), lt(sellerStories.storyUpdatedAt, threshold)))
    .limit(1);

  return rows.map((r) => ({
    kind: "stale_story" as const,
    sellerId: r.sellerId,
    lastUpdatedAt: r.storyUpdatedAt,
  }));
}
