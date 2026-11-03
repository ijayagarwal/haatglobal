import "server-only";

/**
 * KYC storage helper — uploads private documents (cancelled cheques, etc.)
 * into the private `kyc` bucket (Supabase or S3, per STORAGE_PROVIDER).
 *
 * The bucket is private; reads happen only server-side or through signed
 * URLs. ensureKycBucket is idempotent: on Supabase it lazily creates the
 * bucket on first use, on S3 the bucket is provisioned by infra/aws.
 *
 * Path convention: kyc/{userId}/{kind}-{timestamp}.{ext}. userId comes first
 * so we can list/delete a single seller's KYC artefacts in one prefix.
 */

import { objectStore } from "@/lib/integrations/storage";

const BUCKET = "kyc";

async function ensureKycBucket(): Promise<void> {
  await objectStore().ensureBucket(BUCKET, {
    maxBytes: 5 * 1024 * 1024, // 5 MB ceiling per object
    allowedMime: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
  });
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

  const buffer = Buffer.from(await file.arrayBuffer());
  try {
    await objectStore().put(BUCKET, path, buffer, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });
  } catch (e) {
    throw new Error(`Upload failed: ${e instanceof Error ? e.message : "unknown"}`);
  }

  return {
    path: `${BUCKET}/${path}`,
    contentType: file.type || "application/octet-stream",
    bytes: file.size,
  };
}

export type KycDocument = {
  name: string;
  /** Best-effort kind parsed from the filename prefix (cheque/pan/aadhaar). */
  kind: string;
  /** Short-lived signed URL — the bucket is private. Null if signing failed. */
  signedUrl: string | null;
  updatedAt: string | null;
};

/**
 * List a seller's uploaded KYC documents with short-lived signed URLs, for
 * the admin verification surface. The bucket is private, so reads go
 * through per-object signed URLs (1h). Returns [] on any error so the admin
 * page degrades gracefully.
 */
export async function listKycDocuments(userId: string): Promise<KycDocument[]> {
  try {
    const store = objectStore();
    const files = await store.list(BUCKET, userId);
    const docs: KycDocument[] = [];
    for (const f of files) {
      docs.push({
        name: f.name,
        kind: f.name.split("-")[0] ?? "document",
        signedUrl: await store.createDownloadUrl(BUCKET, `${userId}/${f.name}`, 60 * 60),
        updatedAt: f.updatedAt,
      });
    }
    return docs;
  } catch {
    return [];
  }
}

export const KYC_BUCKET = BUCKET;
