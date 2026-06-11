import "server-only";

/**
 * KYC storage helper — uploads private documents (cancelled cheques, etc.)
 * into Supabase Storage under the `kyc` bucket.
 *
 * The bucket is private (`public: false`); reads happen only via the
 * service-role client or signed URLs. ensureKycBucket is idempotent and
 * lazily creates the bucket on first use so a fresh Supabase project Just
 * Works without a dashboard click.
 *
 * Path convention: kyc/{userId}/{kind}-{timestamp}.{ext}. userId comes first
 * so we can list/delete a single seller's KYC artefacts in one prefix.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";

const BUCKET = "kyc";
let bucketReady = false;

async function ensureKycBucket(): Promise<void> {
  if (bucketReady) return;
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: false,
    fileSizeLimit: 5 * 1024 * 1024, // 5 MB ceiling per object
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  });
  // 409 = already exists; that's the idempotent path.
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision kyc bucket: ${error.message}`);
  }
  bucketReady = true;
}

export type UploadResult = {
  path: string;
  contentType: string;
  bytes: number;
};

export async function uploadKycDocument(
  userId: string,
  kind: "cheque" | "pan" | "aadhaar",
  file: File,
): Promise<UploadResult> {
  await ensureKycBucket();

  const ext = (file.name.split(".").pop() ?? "bin").toLowerCase().slice(0, 8);
  const path = `${userId}/${kind}-${Date.now()}.${ext}`;

  const supabase = createSupabaseStorageClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const { error } = await supabase.storage.from(BUCKET).upload(path, buffer, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw new Error(`Upload failed: ${error.message}`);

  return {
    path: `${BUCKET}/${path}`,
    contentType: file.type || "application/octet-stream",
    bytes: file.size,
  };
}

export const KYC_BUCKET = BUCKET;
