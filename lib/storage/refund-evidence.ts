import "server-only";

/**
 * Refund-evidence photo uploads — Plan P4.C057.
 *
 * Buyer can attach up to 4 photos to a refund request (damage,
 * wrong item, etc.). Photos live in a PUBLIC `refund-evidence`
 * bucket — same access pattern as product photos (path is the
 * access control). Once an admin closes a request, the bucket
 * lifecycle policy (BACKLOG) prunes assets older than 90 days.
 *
 * Direct-to-Supabase uploads via signed URLs so big phone photos
 * never round-trip through our Server Action body.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";

const BUCKET = "refund-evidence";
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
let bucketReady = false;

async function ensureBucket(): Promise<void> {
  if (bucketReady) return;
  const supabase = createSupabaseStorageClient();
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: MAX_BYTES,
    allowedMimeTypes: Array.from(ALLOWED_MIME),
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Could not provision refund-evidence bucket: ${error.message}`);
  }
  bucketReady = true;
}

export type RefundEvidenceUploadTicket = {
  signedUrl: string;
  /** Public URL — safe to persist on the refund_request row. */
  publicUrl: string;
  token: string;
};

export async function createRefundEvidenceUploadTicket(input: {
  orderNumber: string;
  fileName: string;
  mediaType: "image/jpeg" | "image/png" | "image/webp";
}): Promise<RefundEvidenceUploadTicket> {
  if (!ALLOWED_MIME.has(input.mediaType)) {
    throw new Error("Unsupported media type. Use JPEG, PNG, or WebP.");
  }
  await ensureBucket();

  const ext = pickExtension(input.fileName, input.mediaType);
  const objectKey = `${input.orderNumber}/evidence-${Date.now()}-${randomSuffix()}.${ext}`;
  const supabase = createSupabaseStorageClient();
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUploadUrl(objectKey);
  if (error || !data) {
    throw new Error(`Could not mint upload URL: ${error?.message ?? "unknown"}`);
  }

  return {
    signedUrl: data.signedUrl,
    publicUrl: `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${objectKey}`,
    token: data.token,
  };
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

export const REFUND_EVIDENCE_BUCKET = BUCKET;
export const REFUND_EVIDENCE_MAX_BYTES = MAX_BYTES;
export const REFUND_EVIDENCE_ALLOWED_MIME = Array.from(ALLOWED_MIME);
export const REFUND_EVIDENCE_MAX_COUNT = 4;
