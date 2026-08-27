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
  // Since DGFT aligned IEC with PAN, a code issued today IS the holder's PAN:
  // five letters, four digits, one letter. The schema previously demanded ten
  // digits, so every seller who registered after the alignment — which is all
  // of them — was told their correct IEC was invalid.
  it("accepts a PAN-format IEC, which is what DGFT issues now", () => {
    expect(iecSchema.safeParse("AABCU9603R").success).toBe(true);
    expect(iecSchema.safeParse("ZZZZZ0000Z").success).toBe(true);
  });

  it("still accepts a legacy 10-digit IEC", () => {
    // Pre-alignment codes are on real export paperwork and stay valid.
    expect(iecSchema.safeParse("1234567890").success).toBe(true);
  });

  it("accepts the canonical mock-failure code (validation-only — failure happens in the verifier)", () => {
    expect(iecSchema.safeParse("0000000000").success).toBe(true);
  });

  it("uppercases, so a lower-case PAN is not rejected for its case", () => {
    const parsed = iecSchema.safeParse("aabcu9603r");
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toBe("AABCU9603R");
  });

  it("rejects the wrong length in either format", () => {
    expect(iecSchema.safeParse("12345").success).toBe(false);
    expect(iecSchema.safeParse("12345678901").success).toBe(false);
    expect(iecSchema.safeParse("AABCU9603").success).toBe(false);
    expect(iecSchema.safeParse("AABCU9603RX").success).toBe(false);
  });

  it("rejects alphanumerics that aren't the PAN shape", () => {
    // Ten characters is not enough on its own — the letter/digit positions
    // are what make it a PAN, and a typo that lands in the wrong slot should
    // be caught here rather than at DGFT.
    expect(iecSchema.safeParse("12345ABCDE").success).toBe(false);
    expect(iecSchema.safeParse("AABC9U603R").success).toBe(false);
    expect(iecSchema.safeParse("AABCU96O3R").success).toBe(false);
  });

  it("trims whitespace", () => {
    expect(iecSchema.safeParse("  1234567890  ").success).toBe(true);
    expect(iecSchema.safeParse("  aabcu9603r  ").success).toBe(true);
  });
});
