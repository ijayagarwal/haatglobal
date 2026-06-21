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
 * through the service-role storage client + per-object signed URLs (1h).
 * Returns [] on any error so the admin page degrades gracefully.
 */
export async function listKycDocuments(userId: string): Promise<KycDocument[]> {
  try {
    const supabase = createSupabaseStorageClient();
    const { data, error } = await supabase.storage.from(BUCKET).list(userId, {
      sortBy: { column: "created_at", order: "desc" },
    });
    if (error || !data) return [];
    // Folder placeholders have a null id; real files carry one.
    const files = data.filter((o) => o.id !== null);
    const docs: KycDocument[] = [];
    for (const f of files) {
      const objectPath = `${userId}/${f.name}`;
      const { data: signed } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(objectPath, 60 * 60);
      docs.push({
        name: f.name,
        kind: f.name.split("-")[0] ?? "document",
        signedUrl: signed?.signedUrl ?? null,
        updatedAt: f.updated_at ?? f.created_at ?? null,
      });
    }
    return docs;
  } catch {
    return [];
  }
}

export const KYC_BUCKET = BUCKET;
