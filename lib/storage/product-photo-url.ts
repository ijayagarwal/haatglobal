import "server-only";

/**
 * Public URL for a product photo's canonical path — split from
 * lib/storage/products.ts so the edge-rendered product share image can use
 * it without bundling the storage SDKs (Vercel's 1 MB edge limit).
 */

import { publicObjectUrl } from "@/lib/integrations/storage/public-url";

const BUCKET = "products";

/** Public URL for an `products/...` canonical path (or a bare object key). */
export function productPhotoPublicUrl(canonicalPath: string): string {
  const objectKey = canonicalPath.startsWith(`${BUCKET}/`)
    ? canonicalPath.slice(BUCKET.length + 1)
    : canonicalPath;
  return publicObjectUrl(BUCKET, objectKey);
}
