import "server-only";

/**
 * Storage for admin-uploaded homepage media — hero stills, hero clips, and
 * recognition logos.
 *
 * Same shape as lib/storage/story.ts (public bucket, auto-provisioned on
 * first use) with two differences that matter:
 *
 *   • Video is allowed, so the size ceiling is 50 MB rather than 8. A hero
 *     clip is the largest thing the site serves; anything approaching that
 *     limit will feel slow on a phone regardless of whether it uploads, so
 *     the admin form says so.
 *   • SVG is allowed for logos. SVG can carry script, so it is only ever
 *     served from this bucket as an <img>/next-image source — never inlined
 *     into the document — which neuters that vector.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";

const BUCKET = "site-media";

/** 50 MB — a hero clip is the heaviest asset on the site. */
export const SITE_MEDIA_MAX_BYTES = 50 * 1024 * 1024;

export const SITE_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/svg+xml",
]);
export const SITE_VIDEO_MIME = new Set(["video/mp4", "video/webm"]);

let bucketReady = false;

async function ensureBucket(): Promise<void> {
  if (bucketReady) return;
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: SITE_MEDIA_MAX_BYTES,
    allowedMimeTypes: [...SITE_IMAGE_MIME, ...SITE_VIDEO_MIME],
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision site-media bucket: ${error.message}`);
  }
  bucketReady = true;
}

export type SiteMediaTicket = {
  /** Signed URL the browser PUTs the bytes to. */
  signedUrl: string;
  token: string;
  /** Where the file will be readable once the PUT lands. */
  publicUrl: string;
  kind: "image" | "video";
};

/**
 * Mint a signed direct-upload URL for one admin asset.
 *
 * The bytes go browser → Supabase, never through a Server Action. That isn't
 * a nicety: Vercel caps a serverless request body around 4.5 MB whatever
 * `serverActions.bodySizeLimit` says, so routing a hero clip through an
 * action would fail in production even though it works locally. Same
 * three-step shape the seller photo pipeline uses.
 *
 * `folder` groups assets ("hero", "recognition") so the bucket stays legible
 * in the Supabase dashboard.
 */
export async function createSiteMediaUploadTicket(input: {
  folder: string;
  mediaType: string;
  bytes: number;
}): Promise<SiteMediaTicket> {
  if (input.bytes <= 0) throw new Error("That file is empty.");
  if (input.bytes > SITE_MEDIA_MAX_BYTES) {
    throw new Error(
      `File is over the 50 MB limit (${(input.bytes / 1024 / 1024).toFixed(1)} MB). Compress it first.`,
    );
  }

  const isImage = SITE_IMAGE_MIME.has(input.mediaType);
  const isVideo = SITE_VIDEO_MIME.has(input.mediaType);
  if (!isImage && !isVideo) {
    throw new Error("Use a JPG, PNG, WebP, AVIF or SVG image, or an MP4/WebM video.");
  }

  await ensureBucket();

  // The object key is generated, never taken from the upload's filename: a
  // user-supplied name can carry path separators or unicode that breaks it.
  const ext = extensionFor(input.mediaType);
  const safeFolder = input.folder.replace(/[^a-z0-9-]/gi, "").slice(0, 32) || "misc";
  const objectKey = `${safeFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;

  const supabase = createSupabaseStorageClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(objectKey);
  if (error || !data) {
    throw new Error(`Could not mint upload URL: ${error?.message ?? "unknown"}`);
  }

  return {
    signedUrl: data.signedUrl,
    token: data.token,
    publicUrl: `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectKey}`,
    kind: isVideo ? "video" : "image",
  };
}

function extensionFor(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    case "image/svg+xml":
      return "svg";
    case "video/mp4":
      return "mp4";
    case "video/webm":
      return "webm";
    default:
      return "bin";
  }
}

export const SITE_MEDIA_BUCKET = BUCKET;
