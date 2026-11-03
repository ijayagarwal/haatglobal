// @vitest-environment node
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { s3Location } from "@/lib/integrations/storage/s3";
import { PRIVATE_BUCKETS, PUBLIC_BUCKETS } from "@/lib/integrations/storage/types";
import {
  backupFilePath,
  compareBucket,
  isRiskyPublicType,
  mediaUrlToObject,
  PUBLIC_CACHE_CONTROL,
  type SourceObject,
  s3TargetFor,
  supabaseObjectPath,
  uploadDecision,
  uploadHeadersFor,
} from "@/scripts/aws/lib/storage-plan";

const cfg = { publicBucket: "haat-media-prod", privateBucket: "haat-private-prod" };

describe("bucket -> S3 mapping", () => {
  it("matches the app's s3Location for every logical bucket", () => {
    for (const bucket of [...PUBLIC_BUCKETS, ...PRIVATE_BUCKETS]) {
      const name = "seller 1/photo é.jpg";
      const mine = s3TargetFor(cfg, bucket, name);
      expect({ Bucket: mine.Bucket, Key: mine.Key }).toEqual(s3Location(cfg, bucket, name));
    }
  });

  it("puts public buckets in the media bucket and private ones in the private bucket", () => {
    expect(s3TargetFor(cfg, "products", "a.jpg")).toEqual({
      Bucket: "haat-media-prod",
      Key: "products/a.jpg",
      isPublic: true,
    });
    expect(s3TargetFor(cfg, "kyc", "u/pan.pdf")).toEqual({
      Bucket: "haat-private-prod",
      Key: "kyc/u/pan.pdf",
      isPublic: false,
    });
  });

  it("refuses a bucket the app does not know", () => {
    expect(() => s3TargetFor(cfg, "avatars", "a.jpg")).toThrow(/no S3 mapping/);
  });
});

describe("upload headers", () => {
  it("caches public objects for a year and keeps the source type", () => {
    expect(uploadHeadersFor({ bucket: "products", mimetype: "image/webp" })).toEqual({
      ContentType: "image/webp",
      CacheControl: PUBLIC_CACHE_CONTROL,
    });
    expect(PUBLIC_CACHE_CONTROL).toBe("public, max-age=31536000, immutable");
  });

  it("sets no cache header on private objects and defaults a missing type", () => {
    expect(uploadHeadersFor({ bucket: "kyc", mimetype: null })).toEqual({
      ContentType: "application/octet-stream",
    });
  });

  it("flags public types a browser could render as a page", () => {
    expect(isRiskyPublicType("image/jpeg")).toBe(false);
    expect(isRiskyPublicType("video/mp4")).toBe(false);
    expect(isRiskyPublicType("application/pdf")).toBe(false);
    expect(isRiskyPublicType("text/html")).toBe(true);
    expect(isRiskyPublicType("image/svg+xml")).toBe(true);
    expect(isRiskyPublicType(null)).toBe(true);
  });
});

describe("object paths", () => {
  it("percent-encodes each segment for the Storage API", () => {
    expect(supabaseObjectPath("products", "s 1/naïve #1?.jpg")).toBe(
      "products/s%201/na%C3%AFve%20%231%3F.jpg",
    );
  });

  it("finds an object in the backup folder", () => {
    expect(backupFilePath("E:/b", "products", "s1/a.jpg")).toBe(
      join("E:/b", "storage", "products", "s1", "a.jpg"),
    );
  });
});

describe("uploadDecision", () => {
  const src = { size: 100, updatedAt: "2026-11-03 10:00:00+00" };

  it("uploads what S3 lacks, or holds at another size", () => {
    expect(uploadDecision(src, null, false).upload).toBe(true);
    expect(uploadDecision(src, { size: 99, metadata: {} }, false).upload).toBe(true);
  });

  it("skips a same-size object", () => {
    expect(uploadDecision(src, { size: 100, metadata: {} }, false)).toEqual({
      upload: false,
      reason: "same size",
    });
  });

  it("re-uploads a same-size object replaced on the source since the last copy", () => {
    const head = { size: 100, metadata: { "source-updated-at": "2026-11-01 09:00:00+00" } };
    expect(uploadDecision(src, head, false)).toEqual({ upload: true, reason: "changed on source" });
  });

  it("uploads everything with --force", () => {
    expect(uploadDecision(src, { size: 100, metadata: {} }, true).upload).toBe(true);
  });
});

describe("mediaUrlToObject", () => {
  const base = "https://media.haatglobal.com";

  it("decodes percent-encoded paths to the S3 key", () => {
    expect(mediaUrlToObject(`${base}/products/s%201/caf%C3%A9.jpg`, base)).toEqual({
      bucket: "products",
      name: "s 1/café.jpg",
      key: "products/s 1/café.jpg",
    });
  });

  it("accepts unencoded paths and drops query and fragment", () => {
    expect(mediaUrlToObject(`${base}/site-media/hero one.mp4?v=2#t=3`, base)?.key).toBe(
      "site-media/hero one.mp4",
    );
  });

  it("keeps a malformed escape as written", () => {
    expect(mediaUrlToObject(`${base}/products/100%.jpg`, base)?.name).toBe("100%.jpg");
  });

  it("ignores URLs elsewhere and bare bucket paths", () => {
    expect(mediaUrlToObject("https://example.com/products/a.jpg", base)).toBeNull();
    expect(mediaUrlToObject(`${base}/products`, base)).toBeNull();
  });
});

describe("compareBucket", () => {
  const o = (name: string, size: number | null): SourceObject => ({
    bucket: "products",
    name,
    size,
    mimetype: "image/jpeg",
    updatedAt: null,
  });

  it("counts, sizes, missing, mismatched and extra objects", () => {
    const source = [
      o("a.jpg", 10),
      o("b.jpg", 20),
      o("c d.jpg", 30),
      { ...o("x", 5), bucket: "kyc" },
    ];
    const s3 = new Map([
      ["products/a.jpg", 10],
      ["products/b.jpg", 21],
      ["products/old.jpg", 7],
    ]);
    expect(compareBucket("products", source, s3)).toEqual({
      bucket: "products",
      sourceCount: 3,
      sourceBytes: 60,
      s3Count: 3,
      s3Bytes: 38,
      missing: ["c d.jpg"],
      sizeMismatch: [{ name: "b.jpg", source: 20, s3: 21 }],
      extra: ["old.jpg"],
    });
  });

  it("is clean when everything matches", () => {
    const cmp = compareBucket("products", [o("a.jpg", 10)], new Map([["products/a.jpg", 10]]));
    expect(cmp.missing.length + cmp.sizeMismatch.length + cmp.extra.length).toBe(0);
  });
});
