import "server-only";

/**
 * Storage helpers for product photos.
 *
 * Strategy: a public `products` bucket where the path itself is the
 * access control — paths embed seller + product UUIDs, so until a
 * product is published the URL is in nobody's hands. Once published,
 * the URL ships in the product row. That keeps reads on a CDN-friendly
 * path (no signed-URL expiry, no SEO blocker) without exposing draft
 * inventory.
 *
 * Writes go through SIGNED UPLOAD URLs minted server-side: the client
 * PUTs the file straight to Supabase, never round-tripping it through
 * our Server Action body. That's how a 10-photo, 60 MB shoot stays
 * under the platform's 2 MB action ceiling.
 *
 * Image enhancement / quality scoring (background removal, defect
 * detection) is deliberately DEFERRED per user direction — see
 * BACKLOG (Phase 1.5). qualityScore on product_media stays null at
 * MVP; photos store as the seller shot them.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";

const BUCKET = "products";
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB per file (Spec §15.2)
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
let bucketReady = false;

async function ensureProductsBucket(): Promise<void> {
  if (bucketReady) return;
  // Use the storage client (canonical Supabase URL) for bucket ops too,
  // so admin endpoints round-trip on the same host as signed-upload mints.
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: MAX_BYTES,
    allowedMimeTypes: Array.from(ALLOWED_MIME),
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision products bucket: ${error.message}`);
  }
  bucketReady = true;
}

export type UploadTicket = {
  /** Pre-signed URL the browser PUTs the file to. */
  signedUrl: string;
  /** Canonical storage path "products/{sellerId}/{productId}/{file}". */
  path: string;
  /** Final public URL — safe to embed in <img src> after the upload completes. */
  publicUrl: string;
  /** Pass this back to the matching upload completion call. */
  token: string;
};

export type UploadRequest = {
  sellerId: string;
  productId: string;
  fileName: string;
  /** Caller has already validated the type / size. */
  mediaType: "image/jpeg" | "image/png" | "image/webp";
};

export async function createProductPhotoUploadTicket(req: UploadRequest): Promise<UploadTicket> {
  if (!ALLOWED_MIME.has(req.mediaType)) {
    throw new Error("Unsupported media type. Use JPEG, PNG, or WebP.");
  }

  await ensureProductsBucket();

  const ext = pickExtension(req.fileName, req.mediaType);
  const objectKey = `${req.sellerId}/${req.productId}/photo-${Date.now()}-${randomSuffix()}.${ext}`;
  // Mint the signed URL via the canonical-hosted client so the token's
  // hostname matches what the browser PUTs to.
  const supabase = createSupabaseStorageClient();

  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(objectKey);
  if (error || !data) {
    throw new Error(`Could not mint upload URL: ${error?.message ?? "unknown"}`);
  }

  // The returned `path` must match the {sellerId}/{productId}/... shape
  // that lib/storage/path-guard.ts isOwnedProductPhotoPath() validates.
  // Including the bucket prefix here ("products/{sellerId}/...") caused
  // every real seller's recordProductPhoto call to be rejected with
  // "Invalid upload path" — the bug had been latent since P6.C059
  // because seeded test data skipped this path entirely.
  return {
    signedUrl: data.signedUrl,
    path: objectKey,
    publicUrl: productPhotoPublicUrl(objectKey),
    token: data.token,
  };
}

export async function deleteProductPhoto(canonicalPath: string): Promise<void> {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.from(BUCKET).remove([objectKey]);
  if (error) throw new Error(`Delete failed: ${error.message}`);
}

/** Public URL for an `products/...` canonical path. */
export function productPhotoPublicUrl(canonicalPath: string): string {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectKey}`;
}

function pickExtension(fileName: string, mediaType: string): string {
  const fromName = (fileName.split(".").pop() ?? "").toLowerCase();
  if (/^(jpg|jpeg|png|webp)$/.test(fromName)) return fromName === "jpeg" ? "jpg" : fromName;
  if (mediaType === "image/png") return "png";
  if (mediaType === "image/webp") return "webp";
  return "jpg";
}

function randomSuffix(): string {
  return Math.random().toString(36).slice(2, 8);
}

export const PRODUCTS_BUCKET = BUCKET;
export const PRODUCT_PHOTO_MAX_BYTES = MAX_BYTES;
export const PRODUCT_PHOTO_ALLOWED_MIME = Array.from(ALLOWED_MIME);
export const PRODUCT_PHOTO_MAX_COUNT = 10;
