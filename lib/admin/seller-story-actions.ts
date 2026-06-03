"use server";

/**
 * Admin seller-story curation — Plan P6.C019.
 *
 * The "From the haat" homepage strip surfaces sellers with
 * `storyPublished=true`. Pre-P6 this defaulted to newest-first;
 * admins now pin specific stories via featuredAt. The homepage
 * loader sorts featuredAt DESC NULLS LAST → storyUpdatedAt DESC,
 * so promoted stories lead.
 *
 * Both actions are gated by requireAdmin + write to auditLogs.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, sellerStories } from "@/lib/db/schema";

export async function featureSellerStory(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/seller-stories");
  const storyId = String(formData.get("storyId") ?? "");
  if (!storyId) return;

  const now = new Date();
  await db.update(sellerStories).set({ featuredAt: now }).where(eq(sellerStories.id, storyId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "seller_story.feature",
    targetType: "seller_story",
    targetId: storyId,
    payload: { featuredAt: now.toISOString() },
  });

  revalidatePath("/");
  revalidatePath("/admin/seller-stories");
}

export async function unfeatureSellerStory(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/seller-stories");
  const storyId = String(formData.get("storyId") ?? "");
  if (!storyId) return;

  await db.update(sellerStories).set({ featuredAt: null }).where(eq(sellerStories.id, storyId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "seller_story.unfeature",
    targetType: "seller_story",
    targetId: storyId,
    payload: {},
  });

  revalidatePath("/");
  revalidatePath("/admin/seller-stories");
}
