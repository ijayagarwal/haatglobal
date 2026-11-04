// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createS3ObjectStore, s3Location, s3PublicUrl } from "@/lib/integrations/storage/s3";
import { isPublicBucket, PRIVATE_BUCKETS, PUBLIC_BUCKETS } from "@/lib/integrations/storage/types";
import { rewriteStoredMediaUrl, supabasePublicPrefix } from "@/lib/integrations/storage/urls";

const config = {
  region: "eu-west-2",
  publicBucket: "haat-media-test",
  privateBucket: "haat-private-test",
  publicBaseUrl: "https://media.haatglobal.com/",
  // Signing is local computation — dummy keys never leave the process.
  credentials: { accessKeyId: "AKIATESTTESTTESTTEST", secretAccessKey: "test-secret" },
};

describe("logical → physical bucket mapping", () => {
  it("splits buckets into public and private with no overlap", () => {
    for (const b of PUBLIC_BUCKETS) expect(isPublicBucket(b)).toBe(true);
    for (const b of PRIVATE_BUCKETS) expect(isPublicBucket(b)).toBe(false);
  });

  it("keeps the logical bucket as the key prefix, so stored canonical paths are S3 keys", () => {
    expect(s3Location(config, "products", "s1/p1/photo.jpg")).toEqual({
      Bucket: "haat-media-test",
      Key: "products/s1/p1/photo.jpg",
    });
    expect(s3Location(config, "kyc", "u1/pan-1.pdf")).toEqual({
      Bucket: "haat-private-test",
      Key: "kyc/u1/pan-1.pdf",
    });
  });

  it("builds public URLs on the media domain without a double slash", () => {
    expect(s3PublicUrl(config.publicBaseUrl, "story", "s1/photo-1.jpg")).toBe(
      "https://media.haatglobal.com/story/s1/photo-1.jpg",
    );
  });
});

describe("presigned URLs", () => {
  const store = createS3ObjectStore(config);

  it("signs a browser PUT for the exact content type and size", async () => {
    const { signedUrl, token } = await store.createUploadUrl("products", "s1/p1/photo.jpg", {
      contentType: "image/jpeg",
      bytes: 123_456,
    });
    const url = new URL(signedUrl);
    expect(url.hostname).toBe("haat-media-test.s3.eu-west-2.amazonaws.com");
    expect(url.pathname).toBe("/products/s1/p1/photo.jpg");
    const signed = url.searchParams.get("X-Amz-SignedHeaders") ?? "";
    expect(signed.split(";")).toEqual(expect.arrayContaining(["content-type", "content-length"]));
    expect(token).toBe("");
  });

  it("never bakes a checksum into an upload URL (it would fail every browser PUT)", async () => {
    const { signedUrl } = await store.createUploadUrl("site-media", "hero/1.mp4", {
      contentType: "video/mp4",
    });
    expect(signedUrl.toLowerCase()).not.toContain("checksum");
  });

  it("signs private downloads against the private bucket with the requested lifetime", async () => {
    const signed = await store.createDownloadUrl("docs", "orders/HAT-1/invoice.pdf", 300);
    expect(signed).not.toBeNull();
    const url = new URL(signed as string);
    expect(url.hostname).toBe("haat-private-test.s3.eu-west-2.amazonaws.com");
    expect(url.pathname).toBe("/docs/orders/HAT-1/invoice.pdf");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
  });
});

describe("stored URL rewrite at cutover", () => {
  const from = ["https://abcd.supabase.co", "https://auth.haatglobal.com"];
  const to = "https://media.haatglobal.com";

  it("swaps the Supabase public-object prefix for the media domain", () => {
    expect(
      rewriteStoredMediaUrl(
        "https://abcd.supabase.co/storage/v1/object/public/products/s1/p1/a.jpg",
        from,
        to,
      ),
    ).toBe("https://media.haatglobal.com/products/s1/p1/a.jpg");
    expect(
      rewriteStoredMediaUrl(
        "https://auth.haatglobal.com/storage/v1/object/public/site-media/hero/1.mp4",
        from,
        to,
      ),
    ).toBe("https://media.haatglobal.com/site-media/hero/1.mp4");
  });

  it("leaves everything else alone", () => {
    for (const url of [
      "https://example.com/logo.svg",
      "https://media.haatglobal.com/products/s1/p1/a.jpg",
      "https://abcd.supabase.co/storage/v1/object/sign/kyc/u1/pan.pdf?token=x",
      "https://other.supabase.co/storage/v1/object/public/products/a.jpg",
    ]) {
      expect(rewriteStoredMediaUrl(url, from, to)).toBe(url);
    }
  });

  it("tolerates a trailing slash on the origin", () => {
    expect(supabasePublicPrefix("https://abcd.supabase.co/")).toBe(
      "https://abcd.supabase.co/storage/v1/object/public/",
    );
  });
});
