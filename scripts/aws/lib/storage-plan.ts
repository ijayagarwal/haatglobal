/**
 * Pure planning helpers for copy-storage / verify-storage / rewrite-urls
 * (tests/unit/migrate-storage.test.ts).
 *
 * The bucket → S3 mapping is the one lib/integrations/storage/s3.ts uses
 * (s3Location): public logical buckets go to S3_PUBLIC_BUCKET, private ones
 * to S3_PRIVATE_BUCKET, key "<logical bucket>/<object name>". s3.ts itself
 * imports "server-only" and cannot load outside Next, so the rule is
 * restated here and a unit test pins the two together.
 */

import { join } from "node:path";
import {
  type Bucket,
  isPublicBucket,
  PRIVATE_BUCKETS,
  PUBLIC_BUCKETS,
} from "../../../lib/integrations/storage/types";

export type S3Buckets = { publicBucket: string; privateBucket: string };

export const PUBLIC_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** S3 user-metadata keys copy-storage writes (sent as x-amz-meta-*). */
export const META_SOURCE_UPDATED_AT = "source-updated-at";
export const META_SOURCE_SHA256 = "source-sha256";

export function isKnownBucket(bucket: string): bucket is Bucket {
  return (
    (PUBLIC_BUCKETS as readonly string[]).includes(bucket) ||
    (PRIVATE_BUCKETS as readonly string[]).includes(bucket)
  );
}

export function s3TargetFor(
  cfg: S3Buckets,
  bucket: string,
  name: string,
): { Bucket: string; Key: string; isPublic: boolean } {
  if (!isKnownBucket(bucket)) {
    throw new Error(
      `Bucket "${bucket}" has no S3 mapping (lib/integrations/storage/types.ts lists the known buckets).`,
    );
  }
  const pub = isPublicBucket(bucket);
  return {
    Bucket: pub ? cfg.publicBucket : cfg.privateBucket,
    Key: `${bucket}/${name}`,
    isPublic: pub,
  };
}

export type SourceObject = {
  bucket: string;
  name: string;
  /** Bytes per storage.objects.metadata.size; null when Supabase did not record it. */
  size: number | null;
  mimetype: string | null;
  /** storage.objects.updated_at as text. */
  updatedAt: string | null;
};

export function uploadHeadersFor(obj: Pick<SourceObject, "bucket" | "mimetype">): {
  ContentType: string;
  CacheControl?: string;
} {
  const ContentType = obj.mimetype || "application/octet-stream";
  return isKnownBucket(obj.bucket) && isPublicBucket(obj.bucket)
    ? { ContentType, CacheControl: PUBLIC_CACHE_CONTROL }
    : { ContentType };
}

/**
 * Public objects whose type a browser might execute or render as a page on
 * the media domain. CloudFront adds a sandboxing CSP, but these deserve a
 * look before cutover.
 */
export function isRiskyPublicType(mimetype: string | null): boolean {
  if (!mimetype) return true;
  const m = mimetype.toLowerCase().split(";")[0].trim();
  if (m === "image/svg+xml") return true;
  return !(
    m.startsWith("image/") ||
    m.startsWith("video/") ||
    m.startsWith("audio/") ||
    m === "application/pdf" ||
    m.startsWith("font/")
  );
}

/** Path for the Supabase Storage API, each segment percent-encoded. */
export function supabaseObjectPath(bucket: string, name: string): string {
  return `${encodeURIComponent(bucket)}/${name.split("/").map(encodeURIComponent).join("/")}`;
}

/** Where scratchpad backup-prod.cjs wrote an object: <root>/storage/<bucket>/<name…>. */
export function backupFilePath(root: string, bucket: string, name: string): string {
  return join(root, "storage", bucket, ...name.split("/"));
}

export type HeadResult = { size: number; metadata: Record<string, string> } | null;

/**
 * Upload unless S3 already holds the object at the same size AND (when both
 * sides know it) the same source updated_at. A same-size replacement on
 * Supabase therefore still re-uploads.
 */
export function uploadDecision(
  source: Pick<SourceObject, "size" | "updatedAt">,
  head: HeadResult,
  force: boolean,
): { upload: boolean; reason: string } {
  if (force) return { upload: true, reason: "forced" };
  if (!head) return { upload: true, reason: "missing" };
  if (source.size !== null && head.size !== source.size) {
    return { upload: true, reason: `size ${head.size} vs source ${source.size}` };
  }
  const recorded = head.metadata[META_SOURCE_UPDATED_AT];
  if (recorded && source.updatedAt && recorded !== source.updatedAt) {
    return { upload: true, reason: "changed on source" };
  }
  return { upload: false, reason: "same size" };
}

/**
 * Split a URL under the media base into the S3 location it reads. CloudFront
 * passes the path through and S3 decodes it, so the key is the
 * percent-DECODED path ("a%20b.jpg" → "a b.jpg"); an unencoded path decodes
 * to itself. Query and fragment are not part of the key.
 */
export function mediaUrlToObject(
  url: string,
  publicBaseUrl: string,
): { bucket: string; name: string; key: string } | null {
  const base = `${publicBaseUrl.replace(/\/+$/, "")}/`;
  if (!url.startsWith(base)) return null;
  const tail = url.slice(base.length).split("#")[0].split("?")[0];
  const segments = tail.split("/").map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const [bucket, ...rest] = segments;
  if (!bucket || rest.length === 0) return null;
  const name = rest.join("/");
  return { bucket, name, key: `${bucket}/${name}` };
}

export type BucketComparison = {
  bucket: string;
  sourceCount: number;
  sourceBytes: number;
  s3Count: number;
  s3Bytes: number;
  missing: string[];
  sizeMismatch: Array<{ name: string; source: number; s3: number }>;
  /** In S3 but not on the source (deleted on Supabase after an earlier copy). */
  extra: string[];
};

/** Per-bucket comparison of the source listing with an S3 listing (key → size). */
export function compareBucket(
  bucket: string,
  source: readonly SourceObject[],
  s3: ReadonlyMap<string, number>,
): BucketComparison {
  const prefix = `${bucket}/`;
  const out: BucketComparison = {
    bucket,
    sourceCount: 0,
    sourceBytes: 0,
    s3Count: s3.size,
    s3Bytes: 0,
    missing: [],
    sizeMismatch: [],
    extra: [],
  };
  for (const size of s3.values()) out.s3Bytes += size;
  const seen = new Set<string>();
  for (const o of source) {
    if (o.bucket !== bucket) continue;
    out.sourceCount++;
    out.sourceBytes += o.size ?? 0;
    const key = prefix + o.name;
    seen.add(key);
    const size = s3.get(key);
    if (size === undefined) out.missing.push(o.name);
    else if (o.size !== null && size !== o.size) {
      out.sizeMismatch.push({ name: o.name, source: o.size, s3: size });
    }
  }
  for (const key of s3.keys()) if (!seen.has(key)) out.extra.push(key.slice(prefix.length));
  return out;
}
