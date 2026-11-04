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
 * Direct-to-storage uploads via signed URLs so big phone photos
 * never round-trip through our Server Action body.
 */

import { objectStore } from "@/lib/integrations/storage";

const BUCKET = "refund-evidence";
const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
async function ensureBucket(): Promise<void> {
  await objectStore().ensureBucket(BUCKET, {
    maxBytes: MAX_BYTES,
    allowedMime: Array.from(ALLOWED_MIME),
  });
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
  /** Exact upload size; S3 refuses any other length. */
  bytes?: number;
}): Promise<RefundEvidenceUploadTicket> {
  if (!ALLOWED_MIME.has(input.mediaType)) {
    throw new Error("Unsupported media type. Use JPEG, PNG, or WebP.");
  }
  await ensureBucket();

  const ext = pickExtension(input.fileName, input.mediaType);
  const objectKey = `${input.orderNumber}/evidence-${Date.now()}-${randomSuffix()}.${ext}`;
  const store = objectStore();
  let upload: { signedUrl: string; token: string };
  try {
    upload = await store.createUploadUrl(BUCKET, objectKey, {
      contentType: input.mediaType,
      bytes: input.bytes,
    });
  } catch (e) {
    throw new Error(`Could not mint upload URL: ${e instanceof Error ? e.message : "unknown"}`);
  }

  return {
    signedUrl: upload.signedUrl,
    publicUrl: store.publicUrl(BUCKET, objectKey),
    token: upload.token,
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
