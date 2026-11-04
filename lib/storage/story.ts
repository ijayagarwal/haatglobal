import "server-only";

/**
 * Storage helpers for seller story photos.
 *
 * Mirror of lib/storage/kyc.ts but with a public bucket — workshop photos
 * are the artisan's storefront, so they're meant to be reachable by any
 * buyer. On Supabase the bucket is auto-created on first use (idempotent);
 * on S3 it is provisioned by infra/aws.
 *
 * Path convention: story/{sellerId}/photo-{timestamp}.{ext}. sellerId is
 * the prefix so listing/deleting a seller's photos is one operation, and
 * orphan cleanup later (P6) reads cleanly.
 */

import { objectStore } from "@/lib/integrations/storage";

const BUCKET = "story";
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per file
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
async function ensureStoryBucket(): Promise<void> {
  await objectStore().ensureBucket(BUCKET, {
    maxBytes: MAX_BYTES,
    allowedMime: Array.from(ALLOWED_MIME),
  });
}

export type StoryPhotoUpload = {
  path: string; // canonical storage path "story/{sellerId}/{name}"
  publicUrl: string;
  bytes: number;
};

export async function uploadStoryPhoto(sellerId: string, file: File): Promise<StoryPhotoUpload> {
  if (file.size > MAX_BYTES) {
    throw new Error(`Photo is over the 8 MB limit (${(file.size / 1024 / 1024).toFixed(1)} MB).`);
  }
  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error("Use a JPG, PNG, or WebP.");
  }

  await ensureStoryBucket();
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().slice(0, 8);
  const objectPath = `${sellerId}/photo-${Date.now()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    await objectStore().put(BUCKET, objectPath, buffer, { contentType: file.type, upsert: false });
  } catch (e) {
    throw new Error(`Upload failed: ${e instanceof Error ? e.message : "unknown"}`);
  }

  return {
    path: `${BUCKET}/${objectPath}`,
    publicUrl: storyPublicUrl(`${BUCKET}/${objectPath}`),
    bytes: file.size,
  };
}

export async function deleteStoryPhoto(canonicalPath: string): Promise<void> {
  // canonical: "story/{sellerId}/{filename}" → object key is everything after
  // the bucket name.
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  try {
    await objectStore().remove(BUCKET, [objectKey]);
  } catch (e) {
    throw new Error(`Delete failed: ${e instanceof Error ? e.message : "unknown"}`);
  }
}

/** Public URL for a canonical "story/..." path. Safe to embed in `<img src>`. */
export function storyPublicUrl(canonicalPath: string): string {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  return objectStore().publicUrl(BUCKET, objectKey);
}

export const STORY_BUCKET = BUCKET;
export const STORY_MAX_BYTES = MAX_BYTES;
