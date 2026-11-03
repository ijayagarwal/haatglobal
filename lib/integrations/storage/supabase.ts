import "server-only";

/**
 * Supabase Storage implementation of the object-store seam.
 *
 * Behaviour is exactly what the storage modules did inline before the seam
 * existed: buckets are created lazily on first use with the caller's policy,
 * uploads go through the canonical-host storage client (so signed-upload
 * tokens carry the hostname the browser PUTs to), and public URLs point at
 * the project's /storage/v1/object/public endpoint.
 */

import { createSupabaseStorageClient } from "@/lib/auth/supabase-server";
import { env } from "@/lib/env";
import {
  type Bucket,
  type BucketPolicy,
  isPublicBucket,
  type ObjectStore,
  type PrivateBucket,
  type PublicBucket,
  type StoredObject,
  type UploadTarget,
} from "./types";

export function createSupabaseObjectStore(): ObjectStore {
  const ready = new Set<Bucket>();

  return {
    async ensureBucket(bucket: Bucket, policy: BucketPolicy): Promise<void> {
      if (ready.has(bucket)) return;
      const supabase = createSupabaseStorageClient();
      const { error } = await supabase.storage.createBucket(bucket, {
        public: isPublicBucket(bucket),
        fileSizeLimit: policy.maxBytes,
        allowedMimeTypes: [...policy.allowedMime],
      });
      // "already exists" is the idempotent path.
      if (error && !/already exists/i.test(error.message)) {
        throw new Error(`Could not provision ${bucket} bucket: ${error.message}`);
      }
      ready.add(bucket);
    },

    async put(bucket, key, body, opts): Promise<void> {
      const supabase = createSupabaseStorageClient();
      const { error } = await supabase.storage.from(bucket).upload(key, body, {
        contentType: opts.contentType,
        upsert: opts.upsert,
      });
      if (error) throw new Error(error.message);
    },

    async remove(bucket, keys): Promise<void> {
      const supabase = createSupabaseStorageClient();
      const { error } = await supabase.storage.from(bucket).remove(keys);
      if (error) throw new Error(error.message);
    },

    async list(bucket, prefix): Promise<StoredObject[]> {
      const supabase = createSupabaseStorageClient();
      const { data, error } = await supabase.storage.from(bucket).list(prefix, {
        sortBy: { column: "created_at", order: "desc" },
      });
      if (error || !data) throw new Error(error?.message ?? "List failed");
      // Folder placeholders have a null id; real files carry one.
      return data
        .filter((o) => o.id !== null)
        .map((o) => ({ name: o.name, updatedAt: o.updated_at ?? o.created_at ?? null }));
    },

    async createUploadUrl(bucket, key): Promise<UploadTarget> {
      const supabase = createSupabaseStorageClient();
      const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(key);
      if (error || !data) throw new Error(error?.message ?? "unknown");
      return { signedUrl: data.signedUrl, token: data.token };
    },

    async createDownloadUrl(
      bucket: PrivateBucket,
      key: string,
      ttlSeconds: number,
    ): Promise<string | null> {
      const supabase = createSupabaseStorageClient();
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(key, ttlSeconds);
      if (error || !data) return null;
      return data.signedUrl;
    },

    publicUrl(bucket: PublicBucket, key: string): string {
      return `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${bucket}/${key}`;
    },
  };
}
