import "server-only";

/**
 * Public URL of an object in a public bucket — the one piece of the storage
 * seam that edge functions need (product share images render on the edge).
 *
 * Deliberately depends on env and pure helpers only: importing the storage
 * implementations would pull the AWS SDK into the edge bundle, and Vercel
 * caps an edge function at 1 MB (the product opengraph image went to
 * 1.11 MB the first time it did).
 */

import { env } from "@/lib/env";
import type { PublicBucket } from "./types";
import { s3PublicUrl } from "./urls";

export function publicObjectUrl(bucket: PublicBucket, key: string): string {
  if (env.STORAGE_PROVIDER === "s3") {
    return s3PublicUrl(env.MEDIA_PUBLIC_BASE_URL as string, bucket, key);
  }
  return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${key}`;
}
