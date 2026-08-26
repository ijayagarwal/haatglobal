"use server";

/**
 * Story-page Server Actions.
 *
 * Three surfaces, three actions:
 *   • saveStoryDetails   — bio / craft / origin_story / languages
 *   • addStoryPhoto      — one photo at a time into Supabase Storage
 *   • removeStoryPhoto   — drop a photo from storage + the jsonb list
 *   • startStoryVideoUpload / attachStoryVideo / removeStoryVideo — videos,
 *     which upload direct-to-storage rather than through the action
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
import {
  createStoryVideoUploadTicket,
  deleteStoryVideo,
  isOwnStoryPath,
} from "@/lib/storage/story-video";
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

export type StoryVideoTicketState =
  | { ok: true; signedUrl: string; path: string; publicUrl: string }
  | { ok: false; message: string };

/**
 * How many workshop videos one story can carry.
 *
 * Multiple is the point — one clip of the loom, one of the dyeing, one of the
 * finishing — but a story page that autoloads a dozen videos is unusable on
 * the mobile connections most of these sellers' buyers are on.
 */
export const MAX_STORY_VIDEOS = 6;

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

// ---------------------------------------------------------------------------
// Workshop videos
// ---------------------------------------------------------------------------

/**
 * Step 1 of 2 — mint a signed URL so the browser can PUT the file straight to
 * storage. The bytes never pass through this action; a serverless request
 * body caps out around 4.5 MB and a workshop clip is far past that.
 */
export async function startStoryVideoUpload(input: {
  mediaType: string;
  bytes: number;
}): Promise<StoryVideoTicketState> {
  const { seller, story } = await requireSellerAndStory();

  const existing = story.workshopVideos ?? [];
  if (existing.length >= MAX_STORY_VIDEOS) {
    return {
      ok: false,
      message: `Up to ${MAX_STORY_VIDEOS} videos — remove one first.`,
    };
  }

  try {
    const ticket = await createStoryVideoUploadTicket({
      sellerId: seller.id,
      mediaType: String(input?.mediaType ?? ""),
      bytes: Number(input?.bytes ?? 0),
    });
    return {
      ok: true,
      signedUrl: ticket.signedUrl,
      path: ticket.path,
      publicUrl: ticket.publicUrl,
    };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Couldn't start the upload." };
  }
}

/**
 * Step 2 of 2 — record a video the browser has already uploaded.
 *
 * The path arrives from the client, so it is re-checked against this seller's
 * prefix. Without that, a seller could post any path in the shared bucket and
 * mount another seller's video on their own story page.
 */
export async function attachStoryVideo(
  _prev: StoryPhotoActionState,
  formData: FormData,
): Promise<StoryPhotoActionState> {
  const { seller, story } = await requireSellerAndStory();

  const path = formData.get("path");
  if (typeof path !== "string" || !path) {
    return { ok: false, message: "Missing video reference." };
  }
  if (!isOwnStoryPath(path, seller.id)) {
    return { ok: false, message: "That video doesn't belong to your workshop." };
  }

  const existing = story.workshopVideos ?? [];
  if (existing.length >= MAX_STORY_VIDEOS) {
    return { ok: false, message: `Up to ${MAX_STORY_VIDEOS} videos — remove one first.` };
  }
  if (existing.some((v) => v.path === path)) {
    return { ok: true };
  }

  const captionRaw = formData.get("caption");
  const caption = typeof captionRaw === "string" ? captionRaw.trim().slice(0, 160) : "";
  const durationRaw = Number(formData.get("durationSec"));
  const durationSec =
    Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : undefined;

  const next = [
    ...existing,
    { path, ...(caption ? { caption } : {}), ...(durationSec ? { durationSec } : {}) },
  ];
  await db
    .update(sellerStories)
    .set({ workshopVideos: next, storyUpdatedAt: new Date() })
    .where(eq(sellerStories.id, story.id));

  revalidatePath("/seller/settings/story");
  revalidatePath(`/sellers/${story.slug}`);
  return { ok: true };
}

export async function removeStoryVideo(
  _prev: StoryPhotoActionState,
  formData: FormData,
): Promise<StoryPhotoActionState> {
  const { seller, story } = await requireSellerAndStory();
  const path = formData.get("path");
  if (typeof path !== "string" || !path) {
    return { ok: false, message: "Missing video reference." };
  }
  if (!isOwnStoryPath(path, seller.id)) {
    return { ok: false, message: "That video doesn't belong to your workshop." };
  }

  const existing = story.workshopVideos ?? [];
  const next = existing.filter((v) => v.path !== path);
  if (next.length === existing.length) {
    return { ok: false, message: "Video not found — already removed?" };
  }

  // Best-effort, same as photos: never leave the row pointing at a file the
  // seller has asked us to forget just because storage was briefly unhappy.
  try {
    await deleteStoryVideo(path);
  } catch {
    // Orphan cleanup is tracked in BACKLOG.
  }

  await db
    .update(sellerStories)
    .set({ workshopVideos: next, storyUpdatedAt: new Date() })
    .where(eq(sellerStories.id, story.id));

  revalidatePath("/seller/settings/story");
  revalidatePath(`/sellers/${story.slug}`);
  return { ok: true };
}
