// @vitest-environment node
// Schema validation only — no DB / network. Pure Zod parsing.

import { describe, expect, it } from "vitest";
import { gstSchema, iecSchema } from "@/lib/seller/schemas";

describe("gstSchema", () => {
  it("accepts a canonical 15-char GSTIN", () => {
    // 08 (Rajasthan) + ABCDE1234F (PAN) + 1 (entity) + Z (literal) + 5 (check)
    expect(gstSchema.safeParse("08ABCDE1234F1Z5").success).toBe(true);
  });

  it("uppercases lower-case input before checking", () => {
    const r = gstSchema.safeParse("08abcde1234f1z5");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("08ABCDE1234F1Z5");
  });

  it("rejects when the entity char is 0", () => {
    expect(gstSchema.safeParse("08ABCDE1234F0Z5").success).toBe(false);
  });

  it("rejects when the literal 'Z' position is wrong", () => {
    expect(gstSchema.safeParse("08ABCDE1234F1Y5").success).toBe(false);
  });

  it("rejects wrong length", () => {
    expect(gstSchema.safeParse("08ABCDE1234F1Z").success).toBe(false);
    expect(gstSchema.safeParse("08ABCDE1234F1Z55").success).toBe(false);
  });

  it("trims whitespace", () => {
    expect(gstSchema.safeParse("  08ABCDE1234F1Z5  ").success).toBe(true);
  });
});

describe("iecSchema", () => {
  it("accepts a 10-digit IEC", () => {
    expect(iecSchema.safeParse("1234567890").success).toBe(true);
  });

  it("accepts the canonical mock-failure code (validation-only — failure happens in the verifier)", () => {
    expect(iecSchema.safeParse("0000000000").success).toBe(true);
  });

  it("rejects non-numeric or wrong length", () => {
    expect(iecSchema.safeParse("12345").success).toBe(false);
    expect(iecSchema.safeParse("12345ABCDE").success).toBe(false);
    expect(iecSchema.safeParse("12345678901").success).toBe(false);
  });

  it("trims whitespace", () => {
    expect(iecSchema.safeParse("  1234567890  ").success).toBe(true);
  });
});
