import "server-only";

/**
 * Amazon S3 implementation of the object-store seam (ADR-014).
 *
 * Two physical buckets stand in for the logical ones:
 *   • a PUBLIC-media bucket, read only through CloudFront (origin access
 *     control — the bucket itself stays private), for products, site-media,
 *     story and refund-evidence;
 *   • a PRIVATE bucket for kyc and docs, read only through presigned URLs.
 *
 * Physical keys are `<logical bucket>/<key>`, so a canonical path stored in
 * the database ("products/{sellerId}/…") is also the S3 key and the URL path
 * under the media domain. The cutover rewrites stored Supabase URLs by
 * swapping one prefix for another (lib/integrations/storage/urls.ts).
 *
 * Config is passed in, not read from env, so the module is testable offline;
 * index.ts wires it to the environment.
 */

import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  type Bucket,
  isPublicBucket,
  type ObjectStore,
  type PrivateBucket,
  type PublicBucket,
  type StoredObject,
  type UploadTarget,
} from "./types";

export type S3StoreConfig = {
  region: string;
  publicBucket: string;
  privateBucket: string;
  /** Public media origin, e.g. https://media.haatglobal.com (no trailing slash). */
  publicBaseUrl: string;
  /** Omitted → the SDK's default chain (an AWS profile locally). */
  credentials?: { accessKeyId: string; secretAccessKey: string };
  /** How long a browser has to START an upload. Default 15 minutes. */
  uploadUrlTtlSeconds?: number;
};

export function createS3Client(config: S3StoreConfig): S3Client {
  return new S3Client({
    region: config.region,
    credentials: config.credentials,
    // SDK v3 (≥3.729) adds CRC32 checksums to every PutObject by default.
    // For a PRESIGNED put that bakes the checksum of an empty body into the
    // URL, and every browser upload fails the integrity check. Only send a
    // checksum where S3 requires one (DeleteObjects).
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

/** Physical bucket + key for a logical bucket's object. */
export function s3Location(
  config: Pick<S3StoreConfig, "publicBucket" | "privateBucket">,
  bucket: Bucket,
  key: string,
): { Bucket: string; Key: string } {
  return {
    Bucket: isPublicBucket(bucket) ? config.publicBucket : config.privateBucket,
    Key: `${bucket}/${key}`,
  };
}

export function s3PublicUrl(publicBaseUrl: string, bucket: PublicBucket, key: string): string {
  return `${publicBaseUrl.replace(/\/+$/, "")}/${bucket}/${key}`;
}

export function createS3ObjectStore(
  config: S3StoreConfig,
  client: S3Client = createS3Client(config),
): ObjectStore {
  const uploadTtl = config.uploadUrlTtlSeconds ?? 15 * 60;

  return {
    // Buckets, their encryption, CORS and replication are provisioned by
    // infra/aws; the app never creates or reconfigures them.
    async ensureBucket(): Promise<void> {},

    async put(bucket, key, body, opts): Promise<void> {
      await client.send(
        new PutObjectCommand({
          ...s3Location(config, bucket, key),
          Body: body,
          ContentType: opts.contentType,
          // Conditional write: refuse to replace an existing object.
          ...(opts.upsert ? {} : { IfNoneMatch: "*" }),
        }),
      );
    },

    async remove(bucket, keys): Promise<void> {
      if (keys.length === 0) return;
      const location = s3Location(config, bucket, "");
      const result = await client.send(
        new DeleteObjectsCommand({
          Bucket: location.Bucket,
          Delete: { Objects: keys.map((k) => ({ Key: `${bucket}/${k}` })), Quiet: true },
        }),
      );
      const failed = result.Errors?.[0];
      if (failed) throw new Error(`${failed.Code ?? "Error"}: ${failed.Message ?? failed.Key}`);
    },

    async list(bucket, prefix): Promise<StoredObject[]> {
      const location = s3Location(config, bucket, `${prefix.replace(/\/+$/, "")}/`);
      const out: Array<StoredObject & { at: number }> = [];
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({
            Bucket: location.Bucket,
            Prefix: location.Key,
            Delimiter: "/",
            ContinuationToken: token,
          }),
        );
        for (const o of page.Contents ?? []) {
          if (!o.Key || o.Key === location.Key) continue;
          out.push({
            name: o.Key.slice(location.Key.length),
            updatedAt: o.LastModified?.toISOString() ?? null,
            at: o.LastModified?.getTime() ?? 0,
          });
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      out.sort((a, b) => b.at - a.at);
      return out.map(({ name, updatedAt }) => ({ name, updatedAt }));
    },

    async createUploadUrl(bucket, key, opts): Promise<UploadTarget> {
      const signedUrl = await getSignedUrl(
        client,
        new PutObjectCommand({
          ...s3Location(config, bucket, key),
          ContentType: opts.contentType,
          // A signed length makes S3 refuse any other size — the bucket-level
          // size limit Supabase enforced, per upload.
          ...(opts.bytes !== undefined ? { ContentLength: opts.bytes } : {}),
        }),
        {
          expiresIn: uploadTtl,
          // The presigner leaves Content-Type unsigned by default, which would
          // let a browser store a validated "image/jpeg" ticket as text/html
          // and have the media domain serve it as a page. Signing it pins the
          // type the server approved.
          signableHeaders: new Set(["content-type"]),
        },
      );
      return { signedUrl, token: "" };
    },

    async createDownloadUrl(
      bucket: PrivateBucket,
      key: string,
      ttlSeconds: number,
    ): Promise<string | null> {
      try {
        return await getSignedUrl(client, new GetObjectCommand(s3Location(config, bucket, key)), {
          expiresIn: ttlSeconds,
        });
      } catch {
        return null;
      }
    },

    publicUrl(bucket: PublicBucket, key: string): string {
      return s3PublicUrl(config.publicBaseUrl, bucket, key);
    },
  };
}
