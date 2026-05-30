// @vitest-environment node
// Schema validation only — no DB / network. Pure Zod parsing.

import { describe, expect, it } from "vitest";
import {
  aadhaarInitSchema,
  aadhaarVerifySchema,
  indianPhoneSchema,
  otpSchema,
  panSchema,
  panVerifySchema,
} from "@/lib/seller/schemas";

describe("aadhaarSchema", () => {
  it("accepts a valid 12-digit Aadhaar (no leading 0/1)", () => {
    const r = aadhaarInitSchema.safeParse({ aadhaar: "234567890123", phone: "9509612425" });
    expect(r.success).toBe(true);
  });

  it("rejects an Aadhaar that's too short", () => {
    const r = aadhaarInitSchema.safeParse({ aadhaar: "12345", phone: "9509612425" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path[0]).toBe("aadhaar");
  });

  it("rejects an Aadhaar starting with 0 or 1 (UIDAI invariant)", () => {
    expect(
      aadhaarInitSchema.safeParse({ aadhaar: "012345678901", phone: "9509612425" }).success,
    ).toBe(false);
    expect(
      aadhaarInitSchema.safeParse({ aadhaar: "112345678901", phone: "9509612425" }).success,
    ).toBe(false);
  });

  it("trims surrounding whitespace before validating", () => {
    const r = aadhaarInitSchema.safeParse({ aadhaar: "  234567890123  ", phone: "9509612425" });
    expect(r.success).toBe(true);
  });
});

describe("indianPhoneSchema", () => {
  it("accepts a 10-digit mobile starting 6/7/8/9", () => {
    expect(indianPhoneSchema.safeParse("9509612425").success).toBe(true);
    expect(indianPhoneSchema.safeParse("6000000000").success).toBe(true);
  });

  it("accepts the +91 prefix", () => {
    expect(indianPhoneSchema.safeParse("+919509612425").success).toBe(true);
  });

  it("rejects mobiles starting 2-5", () => {
    expect(indianPhoneSchema.safeParse("5509612425").success).toBe(false);
  });

  it("rejects landline-length numbers", () => {
    expect(indianPhoneSchema.safeParse("141111111").success).toBe(false);
  });
});

describe("otpSchema", () => {
  it("accepts exactly 6 digits", () => {
    expect(otpSchema.safeParse("123456").success).toBe(true);
  });

  it("rejects non-numeric or wrong length", () => {
    expect(otpSchema.safeParse("12345").success).toBe(false);
    expect(otpSchema.safeParse("12345A").success).toBe(false);
    expect(otpSchema.safeParse("1234567").success).toBe(false);
  });
});

describe("panSchema", () => {
  it("accepts a canonical PAN format AAAAA9999A", () => {
    expect(panSchema.safeParse("ABCDE1234F").success).toBe(true);
  });

  it("uppercases lower-case PANs before checking", () => {
    const r = panSchema.safeParse("abcde1234f");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("ABCDE1234F");
  });

  it("rejects junk", () => {
    expect(panSchema.safeParse("12345ABCDE").success).toBe(false);
    expect(panSchema.safeParse("ABCDE12345").success).toBe(false);
  });
});

describe("aadhaarVerifySchema", () => {
  it("requires both a refId and an OTP", () => {
    expect(aadhaarVerifySchema.safeParse({ refId: "", otp: "123456" }).success).toBe(false);
    expect(aadhaarVerifySchema.safeParse({ refId: "ref", otp: "12" }).success).toBe(false);
    expect(aadhaarVerifySchema.safeParse({ refId: "ref", otp: "123456" }).success).toBe(true);
  });
});

describe("panVerifySchema", () => {
  it("accepts a clean PAN + name", () => {
    const r = panVerifySchema.safeParse({ pan: "ABCDE1234F", nameOnPan: "Jay Agarwal" });
    expect(r.success).toBe(true);
  });

  it("requires a name", () => {
    const r = panVerifySchema.safeParse({ pan: "ABCDE1234F", nameOnPan: "" });
    expect(r.success).toBe(false);
  });
});
