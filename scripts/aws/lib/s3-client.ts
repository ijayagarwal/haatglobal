/**
 * S3 access for the migration tools, with the operator's AWS profile (the
 * admin `haat` profile from `aws configure --profile haat`), not the app's
 * storage key.
 */

import {
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { EnvMap } from "./config";
import type { HeadResult } from "./storage-plan";

export function makeS3(env: EnvMap): S3Client {
  const region = env.S3_REGION;
  if (!region) throw new Error("S3_REGION is required.");
  return new S3Client({
    region,
    ...(env.AWS_PROFILE ? { profile: env.AWS_PROFILE } : {}),
    maxAttempts: 5,
  });
}

function httpStatus(e: unknown): number | undefined {
  return (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
}

export async function headObject(s3: S3Client, Bucket: string, Key: string): Promise<HeadResult> {
  try {
    const r = await s3.send(new HeadObjectCommand({ Bucket, Key }));
    return { size: r.ContentLength ?? 0, metadata: r.Metadata ?? {} };
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (httpStatus(e) === 404 || name === "NotFound" || name === "NoSuchKey") return null;
    throw e;
  }
}

export async function putObject(
  s3: S3Client,
  input: {
    Bucket: string;
    Key: string;
    Body: Uint8Array;
    ContentType: string;
    CacheControl?: string;
    Metadata: Record<string, string>;
  },
): Promise<void> {
  await s3.send(
    new PutObjectCommand({
      ...input,
      ContentLength: input.Body.byteLength,
    }),
  );
}

/** Every key under `prefix` with its size. */
export async function listPrefix(
  s3: S3Client,
  Bucket: string,
  Prefix: string,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  let token: string | undefined;
  do {
    const page = await s3.send(
      new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken: token, MaxKeys: 1000 }),
    );
    for (const o of page.Contents ?? []) if (o.Key) out.set(o.Key, o.Size ?? 0);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return out;
}

export async function headBucket(s3: S3Client, Bucket: string): Promise<void> {
  await s3.send(new HeadBucketCommand({ Bucket }));
}

export function s3ErrorMessage(e: unknown): string {
  const err = e as { name?: string; message?: string };
  const status = httpStatus(e);
  return `${err?.name ?? "Error"}${status ? ` (HTTP ${status})` : ""}: ${err?.message ?? String(e)}`;
}
