import "server-only";

/**
 * Supabase Storage upload + signed URL minting for the three customs
 * docs. Plan P4.C053.
 *
 * Bucket: `docs` (private). Path layout:
 *   `orders/{orderNumber}/{filename}`
 *
 * Privacy: docs contain buyer + seller PII (full names, addresses,
 * IEC). The bucket is PRIVATE — every read goes through a 5-minute
 * signed URL minted server-side per request. No public URLs.
 *
 * Idempotency: uploads use `upsert: true` so re-runs of the
 * mark-packed flow (e.g. retries) don't error on already-uploaded
 * docs — the second write replaces the first byte-for-byte.
 */

import { createSupabaseServiceClient } from "@/lib/auth/supabase-server";
import type { GeneratedDoc } from "./types";

const BUCKET = "docs";
const SIGNED_URL_TTL_SECONDS = 5 * 60; // 5 minutes
let bucketReady = false;

async function ensureDocsBucket(): Promise<void> {
  if (bucketReady) return;
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: false,
    // 4 MB ceiling per doc — A4 PDFs are usually <100 KB, this is
    // headroom in case a future addendum embeds product photos.
    fileSizeLimit: 4 * 1024 * 1024,
    allowedMimeTypes: ["application/pdf"],
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision docs bucket: ${error.message}`);
  }
  bucketReady = true;
}

export type UploadedDoc = {
  filename: string;
  path: string;
};

export async function uploadOrderDoc(orderNumber: string, doc: GeneratedDoc): Promise<UploadedDoc> {
  await ensureDocsBucket();
  const objectKey = `orders/${orderNumber}/${doc.filename}`;
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.storage.from(BUCKET).upload(objectKey, doc.bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) {
    throw new Error(`Could not upload ${doc.filename}: ${error.message}`);
  }
  return {
    filename: doc.filename,
    path: `${BUCKET}/${objectKey}`,
  };
}

/**
 * Mint a 5-minute signed download URL for an uploaded doc. The
 * seller order detail page renders these into a server-side
 * `<a href>`; the link works for the page's TTL and then expires.
 */
export async function signOrderDocUrl(canonicalPath: string): Promise<string | null> {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(objectKey, SIGNED_URL_TTL_SECONDS);
  if (error || !data) return null;
  return data.signedUrl;
}

export const DOCS_BUCKET = BUCKET;
export const DOCS_SIGNED_URL_TTL_SECONDS = SIGNED_URL_TTL_SECONDS;

/**
 * Seller-namespace upload — used by monthly statements + FIRCs
 * (P4.C073, P4.C074). Path: `sellers/{sellerId}/{filename}`. Same
 * private bucket as order docs; same 5-minute signed-URL TTL.
 */
export async function uploadSellerDoc(sellerId: string, doc: GeneratedDoc): Promise<UploadedDoc> {
  await ensureDocsBucket();
  const objectKey = `sellers/${sellerId}/${doc.filename}`;
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.storage.from(BUCKET).upload(objectKey, doc.bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) {
    throw new Error(`Could not upload ${doc.filename}: ${error.message}`);
  }
  return {
    filename: doc.filename,
    path: `${BUCKET}/${objectKey}`,
  };
}
