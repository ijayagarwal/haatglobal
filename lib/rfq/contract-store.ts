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

import { createSupabaseServiceClient } from "@/lib/auth/supabase-server";

const BUCKET = "docs";
const SIGNED_URL_TTL_SECONDS = 5 * 60;
let bucketReady = false;

async function ensureDocsBucket(): Promise<void> {
  if (bucketReady) return;
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: 4 * 1024 * 1024,
    allowedMimeTypes: ["application/pdf"],
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision docs bucket: ${error.message}`);
  }
  bucketReady = true;
}

export async function uploadContractPdf(
  rfqId: string,
  contractId: string,
  bytes: Uint8Array,
): Promise<string> {
  await ensureDocsBucket();
  const objectKey = `contracts/${rfqId}/${contractId}.pdf`;
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.storage.from(BUCKET).upload(objectKey, bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) {
    throw new Error(`Could not upload contract PDF: ${error.message}`);
  }
  return `${BUCKET}/${objectKey}`;
}

export async function signContractUrl(canonicalPath: string): Promise<string | null> {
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
