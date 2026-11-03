import "server-only";

/**
 * Contract PDF storage — Plan P5.C042.
 *
 * Uploads accepted-quote contract PDFs to the existing `docs` bucket
 * (private). Path layout: `contracts/{rfqId}/{contractId}.pdf`.
 *
 * Same private-bucket + signed-URL pattern as customs docs
 * (lib/docs/store.ts); 5-minute TTL. Buyers + the seller of the
 * winning quote can mint a signed URL on demand.
 */

import { objectStore } from "@/lib/integrations/storage";

const BUCKET = "docs";
const SIGNED_URL_TTL_SECONDS = 5 * 60;

async function ensureDocsBucket(): Promise<void> {
  await objectStore().ensureBucket(BUCKET, {
    maxBytes: 4 * 1024 * 1024,
    allowedMime: ["application/pdf"],
  });
}

export async function uploadContractPdf(
  rfqId: string,
  contractId: string,
  bytes: Uint8Array,
): Promise<string> {
  await ensureDocsBucket();
  const objectKey = `contracts/${rfqId}/${contractId}.pdf`;
  try {
    await objectStore().put(BUCKET, objectKey, bytes, {
      contentType: "application/pdf",
      upsert: true,
    });
  } catch (e) {
    throw new Error(`Could not upload contract PDF: ${e instanceof Error ? e.message : "unknown"}`);
  }
  return `${BUCKET}/${objectKey}`;
}

export async function signContractUrl(canonicalPath: string): Promise<string | null> {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  return objectStore().createDownloadUrl(BUCKET, objectKey, SIGNED_URL_TTL_SECONDS);
}
