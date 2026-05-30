// @vitest-environment node
// Pure schema tests — no DB / network.

import { describe, expect, it } from "vitest";
import {
  productPhotoMediaTypeSchema,
  recordProductPhotoSchema,
  removeProductPhotoSchema,
  reorderProductPhotosSchema,
  requestProductPhotoUploadSchema,
} from "@/lib/seller/product-schemas";

// Valid UUID v4 — Zod's .uuid() validates the version nibble.
const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";

describe("productPhotoMediaTypeSchema", () => {
  it("accepts the three supported MIME types", () => {
    expect(productPhotoMediaTypeSchema.safeParse("image/jpeg").success).toBe(true);
    expect(productPhotoMediaTypeSchema.safeParse("image/png").success).toBe(true);
    expect(productPhotoMediaTypeSchema.safeParse("image/webp").success).toBe(true);
  });

  it("rejects HEIC, GIF, and SVG", () => {
    expect(productPhotoMediaTypeSchema.safeParse("image/heic").success).toBe(false);
    expect(productPhotoMediaTypeSchema.safeParse("image/gif").success).toBe(false);
    expect(productPhotoMediaTypeSchema.safeParse("image/svg+xml").success).toBe(false);
  });
});

describe("requestProductPhotoUploadSchema", () => {
  const good = {
    productId: PRODUCT_ID,
    fileName: "shawl.jpg",
    mediaType: "image/jpeg" as const,
    fileSizeBytes: 1_500_000,
  };

  it("accepts a clean request", () => {
    expect(requestProductPhotoUploadSchema.safeParse(good).success).toBe(true);
  });

  it("rejects a non-UUID productId", () => {
    expect(
      requestProductPhotoUploadSchema.safeParse({ ...good, productId: "not-a-uuid" }).success,
    ).toBe(false);
  });

  it("rejects files over the 8 MB ceiling", () => {
    expect(
      requestProductPhotoUploadSchema.safeParse({ ...good, fileSizeBytes: 9 * 1024 * 1024 })
        .success,
    ).toBe(false);
  });

  it("rejects zero-byte files", () => {
    expect(requestProductPhotoUploadSchema.safeParse({ ...good, fileSizeBytes: 0 }).success).toBe(
      false,
    );
  });
});

describe("recordProductPhotoSchema", () => {
  const good = {
    productId: PRODUCT_ID,
    path: "products/seller-id/product-id/photo-1.jpg",
    mediaType: "image/jpeg" as const,
    bytes: 1024,
  };

  it("accepts a clean record", () => {
    expect(recordProductPhotoSchema.safeParse(good).success).toBe(true);
  });

  it("accepts an explicit alt string", () => {
    const r = recordProductPhotoSchema.safeParse({ ...good, alt: "Banarasi silk shawl, hero" });
    expect(r.success).toBe(true);
  });

  it("defaults alt to an empty string", () => {
    const r = recordProductPhotoSchema.safeParse(good);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.alt).toBe("");
  });
});

describe("removeProductPhotoSchema", () => {
  it("accepts a path + productId pair", () => {
    expect(
      removeProductPhotoSchema.safeParse({ productId: PRODUCT_ID, path: "products/x/y/z.jpg" })
        .success,
    ).toBe(true);
  });

  it("rejects empty paths", () => {
    expect(removeProductPhotoSchema.safeParse({ productId: PRODUCT_ID, path: "" }).success).toBe(
      false,
    );
  });
});

describe("reorderProductPhotosSchema", () => {
  it("accepts 1-10 paths", () => {
    expect(
      reorderProductPhotosSchema.safeParse({
        productId: PRODUCT_ID,
        paths: ["a", "b", "c"],
      }).success,
    ).toBe(true);
  });

  it("rejects more than 10 paths", () => {
    expect(
      reorderProductPhotosSchema.safeParse({
        productId: PRODUCT_ID,
        paths: Array.from({ length: 11 }, (_, i) => `p-${i}`),
      }).success,
    ).toBe(false);
  });

  it("rejects an empty path list", () => {
    expect(reorderProductPhotosSchema.safeParse({ productId: PRODUCT_ID, paths: [] }).success).toBe(
      false,
    );
  });
});
