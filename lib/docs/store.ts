import "server-only";

/**
 * Private-bucket upload + signed URL minting for the three customs
 * docs (Supabase or S3, per STORAGE_PROVIDER). Plan P4.C053.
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

import { objectStore } from "@/lib/integrations/storage";
import type { GeneratedDoc } from "./types";

const BUCKET = "docs";
const SIGNED_URL_TTL_SECONDS = 5 * 60; // 5 minutes

async function ensureDocsBucket(): Promise<void> {
  await objectStore().ensureBucket(BUCKET, {
    // 4 MB ceiling per doc — A4 PDFs are usually <100 KB, this is
    // headroom in case a future addendum embeds product photos.
    maxBytes: 4 * 1024 * 1024,
    allowedMime: ["application/pdf"],
  });
}

async function putPdf(objectKey: string, doc: GeneratedDoc): Promise<void> {
  try {
    await objectStore().put(BUCKET, objectKey, doc.bytes, {
      contentType: "application/pdf",
      upsert: true,
    });
  } catch (e) {
    throw new Error(
      `Could not upload ${doc.filename}: ${e instanceof Error ? e.message : "unknown"}`,
    );
  }
}

export type UploadedDoc = {
  filename: string;
  path: string;
};

export async function uploadOrderDoc(orderNumber: string, doc: GeneratedDoc): Promise<UploadedDoc> {
  await ensureDocsBucket();
  const objectKey = `orders/${orderNumber}/${doc.filename}`;
  await putPdf(objectKey, doc);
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
  return objectStore().createDownloadUrl(BUCKET, objectKey, SIGNED_URL_TTL_SECONDS);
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
  await putPdf(objectKey, doc);
  return {
    filename: doc.filename,
    path: `${BUCKET}/${objectKey}`,
  };
}
