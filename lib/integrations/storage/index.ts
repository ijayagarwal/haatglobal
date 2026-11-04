import "server-only";

/**
 * Object storage entry point. Storage modules (lib/storage/*, lib/docs,
 * lib/rfq) call `objectStore()` and never reach into an implementation, so
 * STORAGE_PROVIDER alone decides where files go (ADR-014).
 */

import { env } from "@/lib/env";
import { createS3ObjectStore } from "./s3";
import { createSupabaseObjectStore } from "./supabase";
import type { ObjectStore } from "./types";

export * from "./types";

let cached: ObjectStore | null = null;

function build(): ObjectStore {
  switch (env.STORAGE_PROVIDER) {
    case "supabase":
      return createSupabaseObjectStore();
    case "s3":
      // Presence of every S3_* value is enforced by the env validator.
      return createS3ObjectStore({
        region: env.S3_REGION as string,
        publicBucket: env.S3_PUBLIC_BUCKET as string,
        privateBucket: env.S3_PRIVATE_BUCKET as string,
        publicBaseUrl: env.MEDIA_PUBLIC_BASE_URL as string,
        credentials:
          env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
            ? { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }
            : undefined,
      });
    default:
      throw new Error(`Unknown STORAGE_PROVIDER: ${env.STORAGE_PROVIDER as string}`);
  }
}

export function objectStore(): ObjectStore {
  if (!cached) cached = build();
  return cached;
}
