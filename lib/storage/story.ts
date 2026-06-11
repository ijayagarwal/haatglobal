import "server-only";

/**
 * Storage helpers for seller story photos.
 *
 * Mirror of lib/storage/kyc.ts but with a public bucket — workshop photos
 * are the artisan's storefront, so they're meant to be reachable by any
 * buyer. The bucket is auto-created on first use (idempotent) so a fresh
 * Supabase project Just Works without manual dashboard clicks.
 *
 * Path convention: story/{sellerId}/photo-{timestamp}.{ext}. sellerId is
 * the prefix so listing/deleting a seller's photos is one operation, and
 * orphan cleanup later (P6) reads cleanly.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";

const BUCKET = "story";
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per file
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
let bucketReady = false;

async function ensureStoryBucket(): Promise<void> {
  if (bucketReady) return;
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: MAX_BYTES,
    allowedMimeTypes: Array.from(ALLOWED_MIME),
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision story bucket: ${error.message}`);
  }
  bucketReady = true;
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
  const supabase = createSupabaseStorageClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error } = await supabase.storage.from(BUCKET).upload(objectPath, buffer, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw new Error(`Upload failed: ${error.message}`);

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
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.from(BUCKET).remove([objectKey]);
  if (error) throw new Error(`Delete failed: ${error.message}`);
}

/** Public URL for a canonical "story/..." path. Safe to embed in `<img src>`. */
export function storyPublicUrl(canonicalPath: string): string {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectKey}`;
}

export const STORY_BUCKET = BUCKET;
export const STORY_MAX_BYTES = MAX_BYTES;
