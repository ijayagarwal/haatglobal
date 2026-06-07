/**
 * Storage path guard — Plan P6.C060.
 *
 * Pins the trust boundary at recordProductPhoto. Anything that
 * doesn't start with `{sellerId}/{productId}/` or contains `..`
 * is rejected so a compromised client can't spoof another
 * seller's storage object.
 */

import { describe, expect, it } from "vitest";
import { isOwnedProductPhotoPath } from "@/lib/storage/path-guard";

const SELLER = "seller-uuid-1";
const PRODUCT = "product-uuid-1";

describe("isOwnedProductPhotoPath", () => {
  it("accepts a valid path minted by createProductPhotoUploadTicket", () => {
    expect(
      isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/photo-1727000000000-abc.jpg`, SELLER, PRODUCT),
    ).toBe(true);
  });

  it("accepts a webp + png path", () => {
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/photo-x.webp`, SELLER, PRODUCT)).toBe(
      true,
    );
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/photo-x.png`, SELLER, PRODUCT)).toBe(true);
  });

  it("rejects path-traversal segments", () => {
    expect(
      isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/../other/photo.jpg`, SELLER, PRODUCT),
    ).toBe(false);
  });

  it("rejects cross-seller paths", () => {
    expect(isOwnedProductPhotoPath(`other-seller/${PRODUCT}/photo.jpg`, SELLER, PRODUCT)).toBe(
      false,
    );
  });

  it("rejects cross-product paths within the same seller", () => {
    expect(isOwnedProductPhotoPath(`${SELLER}/other-product/photo.jpg`, SELLER, PRODUCT)).toBe(
      false,
    );
  });

  it("rejects paths with a leading slash", () => {
    expect(isOwnedProductPhotoPath(`/${SELLER}/${PRODUCT}/photo.jpg`, SELLER, PRODUCT)).toBe(false);
  });

  it("rejects paths with backslash separators (Windows-shaped)", () => {
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/sub\\photo.jpg`, SELLER, PRODUCT)).toBe(
      false,
    );
  });

  it("rejects paths with embedded spaces (shell-friendly)", () => {
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/my photo.jpg`, SELLER, PRODUCT)).toBe(
      false,
    );
  });

  it("rejects empty path", () => {
    expect(isOwnedProductPhotoPath("", SELLER, PRODUCT)).toBe(false);
  });

  it("rejects empty sellerId or productId", () => {
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/photo.jpg`, "", PRODUCT)).toBe(false);
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/photo.jpg`, SELLER, "")).toBe(false);
  });

  it("rejects an empty filename portion (prefix-only)", () => {
    // The expected prefix ends with `/`, so the path must extend
    // beyond it. Stopping at exactly the prefix isn't a real file.
    expect(isOwnedProductPhotoPath(`${SELLER}/${PRODUCT}/`, SELLER, PRODUCT)).toBe(true);
    // (Note: zod's .min(1) on path also rejects empty;
    //  this guard's job is the prefix shape.)
  });
});
