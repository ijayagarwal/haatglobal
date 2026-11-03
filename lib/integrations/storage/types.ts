/**
 * Object storage seam — where uploaded files live (ADR-014).
 *
 * Two implementations behind one interface, chosen by STORAGE_PROVIDER:
 *   supabase → Supabase Storage (production until the AWS cutover)
 *   s3       → Amazon S3; public files served through CloudFront
 *
 * Callers speak in LOGICAL buckets ("products", "kyc", …) and object keys
 * inside them. Those are the same `<bucket>/<key>` canonical paths already
 * stored in the database, so switching implementations never touches a row.
 * How a logical bucket maps to physical storage is each implementation's
 * business.
 *
 * Pure types + constants — no SDKs, no env — so tests and client code can
 * import the bucket lists.
 */

/** Readable by anyone who has the URL; the path is the access control. */
export const PUBLIC_BUCKETS = ["products", "site-media", "story", "refund-evidence"] as const;
/** Readable only through short-lived signed URLs minted server-side. */
export const PRIVATE_BUCKETS = ["kyc", "docs"] as const;

export type PublicBucket = (typeof PUBLIC_BUCKETS)[number];
export type PrivateBucket = (typeof PRIVATE_BUCKETS)[number];
export type Bucket = PublicBucket | PrivateBucket;

export function isPublicBucket(bucket: Bucket): bucket is PublicBucket {
  return (PUBLIC_BUCKETS as readonly string[]).includes(bucket);
}

/** Limits a bucket enforces on its own, where the backend supports it. */
export type BucketPolicy = {
  maxBytes: number;
  allowedMime: readonly string[];
};

export type StoredObject = {
  /** File name relative to the listed prefix. */
  name: string;
  updatedAt: string | null;
};

/** Where the browser PUTs bytes directly. */
export type UploadTarget = {
  signedUrl: string;
  /** Supabase's upload token; empty on S3, where the URL carries everything. */
  token: string;
};

export interface ObjectStore {
  /**
   * Make sure the bucket exists. Supabase creates buckets lazily on first
   * use; S3 buckets are provisioned by infra/aws, so this is a no-op there.
   */
  ensureBucket(bucket: Bucket, policy: BucketPolicy): Promise<void>;

  /** Server-side write. `upsert: false` fails if the key already exists. */
  put(
    bucket: Bucket,
    key: string,
    body: Uint8Array,
    opts: { contentType: string; upsert: boolean },
  ): Promise<void>;

  remove(bucket: Bucket, keys: string[]): Promise<void>;

  /** Objects directly under `prefix/`, newest first. */
  list(bucket: Bucket, prefix: string): Promise<StoredObject[]>;

  /**
   * A URL the browser PUTs the file to, sending `contentType` as its
   * Content-Type. When `bytes` is known, the upload must be exactly that size
   * (S3 signs the length; Supabase enforces the bucket's size limit instead).
   */
  createUploadUrl(
    bucket: Bucket,
    key: string,
    opts: { contentType: string; bytes?: number },
  ): Promise<UploadTarget>;

  /** Short-lived read URL for a private object, or null when signing fails. */
  createDownloadUrl(bucket: PrivateBucket, key: string, ttlSeconds: number): Promise<string | null>;

  /** Permanent URL for an object in a public bucket. */
  publicUrl(bucket: PublicBucket, key: string): string;
}
