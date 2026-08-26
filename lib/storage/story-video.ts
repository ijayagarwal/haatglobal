import "server-only";

/**
 * Storage helpers for seller story videos.
 *
 * Separate from lib/storage/story.ts because the upload path is genuinely
 * different, not just the mime type. Photos are compressed in the browser and
 * posted through a Server Action; a workshop video is tens of megabytes and a
 * serverless request body caps out around 4.5 MB, so the bytes can never
 * travel through the action. Instead the server mints a signed upload URL,
 * the browser PUTs straight to Supabase Storage, and only the resulting path
 * comes back through an action to be recorded.
 *
 * Shares the public `story` bucket and the same
 * `story/{sellerId}/...` prefix convention, so per-seller listing and orphan
 * cleanup still work as one operation across both media kinds.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";

const BUCKET = "story";

/** 200 MB. A minute of workshop footage off a phone lands well inside this. */
export const STORY_VIDEO_MAX_BYTES = 200 * 1024 * 1024;

/** What a browser can actually play without a transcode step we don't have. */
const ALLOWED_VIDEO_MIME = new Set(["video/mp4", "video/webm", "video/quicktime"]);

export type StoryVideoTicket = {
  signedUrl: string;
  token: string;
  /** Canonical "story/{sellerId}/{file}" path to persist. */
  path: string;
  publicUrl: string;
};

function extensionFor(mime: string): string {
  switch (mime) {
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    case "video/quicktime":
      return "mov";
    default:
      return "bin";
  }
}

/**
 * Mint a one-shot signed upload URL for a seller's workshop video.
 *
 * The object key is generated rather than derived from the upload's filename:
 * a user-supplied name can carry path separators, and a seller-controlled
 * path segment in a shared bucket is how one seller ends up able to write
 * over another's media.
 */
export async function createStoryVideoUploadTicket(input: {
  sellerId: string;
  mediaType: string;
  bytes: number;
}): Promise<StoryVideoTicket> {
  if (input.bytes <= 0) throw new Error("That file is empty.");
  if (input.bytes > STORY_VIDEO_MAX_BYTES) {
    throw new Error(
      `Video is over the 200 MB limit (${(input.bytes / 1024 / 1024).toFixed(0)} MB). Trim it or export it smaller.`,
    );
  }
  if (!ALLOWED_VIDEO_MIME.has(input.mediaType)) {
    throw new Error("Use an MP4, WebM, or MOV video.");
  }

  const ext = extensionFor(input.mediaType);
  const objectKey = `${input.sellerId}/video-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  const supabase = createSupabaseStorageClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(objectKey);
  if (error || !data) {
    throw new Error(`Could not start the upload: ${error?.message ?? "unknown"}`);
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    path: `${BUCKET}/${objectKey}`,
    publicUrl: storyVideoPublicUrl(`${BUCKET}/${objectKey}`),
  };
}

export async function deleteStoryVideo(canonicalPath: string): Promise<void> {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.from(BUCKET).remove([objectKey]);
  if (error) throw new Error(`Delete failed: ${error.message}`);
}

/** Public URL for a canonical "story/..." video path. */
export function storyVideoPublicUrl(canonicalPath: string): string {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectKey}`;
}

/**
 * Does this canonical path belong to this seller?
 *
 * The remove action takes a path from the client, so it has to be checked
 * against the caller rather than trusted. Without this, a seller could post
 * any path in the shared bucket and delete another seller's video.
 */
export function isOwnStoryPath(canonicalPath: string, sellerId: string): boolean {
  return canonicalPath.startsWith(`${BUCKET}/${sellerId}/`);
}
