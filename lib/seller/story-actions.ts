"use server";

/**
 * Story-page Server Actions.
 *
 * Three surfaces, three actions:
 *   • saveStoryDetails   — bio / craft / origin_story / languages
 *   • addStoryPhoto      — one photo at a time into Supabase Storage
 *   • removeStoryPhoto   — drop a photo from storage + the jsonb list
 *   • setStoryPublished  — flip sellers.story_published
 *
 * Every action calls ensureSellerStorySetup so a brand-new seller can
 * start editing without a separate "create row" step. Story_updated_at
 * advances on every successful write so the dashboard's freshness signal
 * (P5) stays accurate.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { sellerStories, sellers } from "@/lib/db/schema";
import { deleteStoryPhoto, uploadStoryPhoto } from "@/lib/storage/story";
import { ensureSellerSetup } from "./onboarding";
import { storyDetailsSchema } from "./schemas";
import { ensureSellerStorySetup } from "./story";

export type StoryActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

export type StoryPhotoActionState = {
  ok: boolean;
  message?: string;
};

function fieldErrorsFrom(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = String(i.path[0] ?? "form");
    if (!out[key]) out[key] = i.message;
  }
  return out;
}

async function requireSellerAndStory() {
  const profile = await requireSeller("/seller/settings/story");
  // The seller row must exist (it does for any seller who completed step 1).
  await ensureSellerSetup(profile.id);
  const [seller] = await db.select().from(sellers).where(eq(sellers.userId, profile.id)).limit(1);
  if (!seller) throw new Error("Seller row missing after ensureSellerSetup — invariant failure.");
  const story = await ensureSellerStorySetup(seller.id, seller.businessName);
  return { profile, seller, story };
}

// ---------------------------------------------------------------------------
// Details — bio / craft / origin / languages
// ---------------------------------------------------------------------------

export async function saveStoryDetails(
  _prev: StoryActionState,
  formData: FormData,
): Promise<StoryActionState> {
  const { seller, story } = await requireSellerAndStory();

  const str = (k: string): string => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = storyDetailsSchema.safeParse({
    craft: str("craft"),
    bio: str("bio"),
    originStory: str("originStory"),
    languagesSpoken: formData.getAll("languagesSpoken").map(String),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }
  const { craft, bio, originStory, languagesSpoken } = parsed.data;

  await db
    .update(sellerStories)
    .set({
      craft: craft || null,
      bio: bio || null,
      originStory: originStory || null,
      storyUpdatedAt: new Date(),
    })
    .where(eq(sellerStories.id, story.id));

  if (languagesSpoken.length > 0) {
    await db.update(sellers).set({ languagesSpoken }).where(eq(sellers.id, seller.id));
  }

  revalidatePath(`/sellers/${story.slug}`);
  return { ok: true, message: "Story details saved." };
}

// ---------------------------------------------------------------------------
// Photos — one upload, one delete, both idempotent on retries
// ---------------------------------------------------------------------------

const MAX_PHOTOS = 8;

export async function addStoryPhoto(
  _prev: StoryPhotoActionState,
  formData: FormData,
): Promise<StoryPhotoActionState> {
  const { seller, story } = await requireSellerAndStory();

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose a photo to upload." };
  }

  const existing = story.workshopPhotos ?? [];
  if (existing.length >= MAX_PHOTOS) {
    return { ok: false, message: `Up to ${MAX_PHOTOS} photos — remove one first.` };
  }

  let upload: Awaited<ReturnType<typeof uploadStoryPhoto>>;
  try {
    upload = await uploadStoryPhoto(seller.id, file);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Upload failed." };
  }

  const next = [...existing, { path: upload.path, alt: "" }];
  await db
    .update(sellerStories)
    .set({ workshopPhotos: next, storyUpdatedAt: new Date() })
    .where(eq(sellerStories.id, story.id));

  revalidatePath("/seller/settings/story");
  revalidatePath(`/sellers/${story.slug}`);
  return { ok: true };
}

export async function removeStoryPhoto(
  _prev: StoryPhotoActionState,
  formData: FormData,
): Promise<StoryPhotoActionState> {
  const { story } = await requireSellerAndStory();
  const path = formData.get("path");
  if (typeof path !== "string" || !path) {
    return { ok: false, message: "Missing photo reference." };
  }

  const existing = story.workshopPhotos ?? [];
  const next = existing.filter((p) => p.path !== path);
  if (next.length === existing.length) {
    return { ok: false, message: "Photo not found — already removed?" };
  }

  // Storage delete is best-effort: a failure here shouldn't leave the row
  // pointing at a now-orphaned file. We always update the row.
  try {
    await deleteStoryPhoto(path);
  } catch {
    // Tracked in BACKLOG as orphan cleanup at P6.
  }

  await db
    .update(sellerStories)
    .set({ workshopPhotos: next, storyUpdatedAt: new Date() })
    .where(eq(sellerStories.id, story.id));

  revalidatePath("/seller/settings/story");
  revalidatePath(`/sellers/${story.slug}`);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Publish toggle
// ---------------------------------------------------------------------------

export async function setStoryPublished(
  _prev: StoryActionState,
  formData: FormData,
): Promise<StoryActionState> {
  const { seller, story } = await requireSellerAndStory();
  const publish = formData.get("publish") === "on" || formData.get("publish") === "true";

  await db.update(sellers).set({ storyPublished: publish }).where(eq(sellers.id, seller.id));

  revalidatePath(`/sellers/${story.slug}`);
  return {
    ok: true,
    message: publish
      ? `Live at /sellers/${story.slug}.`
      : "Story unpublished. You can re-publish whenever you like.",
  };
}
