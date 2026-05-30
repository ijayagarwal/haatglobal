// @vitest-environment node
// Schema validation only — no DB / network. Pure Zod parsing.

import { describe, expect, it } from "vitest";
import { bankAccountNumberSchema, bankAccountSchema, ifscSchema } from "@/lib/seller/schemas";

describe("ifscSchema", () => {
  it("accepts a canonical IFSC", () => {
    expect(ifscSchema.safeParse("HDFC0001234").success).toBe(true);
    expect(ifscSchema.safeParse("SBIN0011223").success).toBe(true);
  });

  it("uppercases lowercase input", () => {
    const r = ifscSchema.safeParse("hdfc0001234");
    expect(r.success).toBe(true);
    if (r.success) expect(r.data).toBe("HDFC0001234");
  });

  it("rejects when the 5th char isn't '0'", () => {
    expect(ifscSchema.safeParse("HDFCA001234").success).toBe(false);
  });

  it("rejects wrong length", () => {
    expect(ifscSchema.safeParse("HDFC000123").success).toBe(false);
    expect(ifscSchema.safeParse("HDFC00012345").success).toBe(false);
  });
});

describe("bankAccountNumberSchema", () => {
  it("accepts 9 to 18 digits", () => {
    expect(bankAccountNumberSchema.safeParse("123456789").success).toBe(true);
    expect(bankAccountNumberSchema.safeParse("123456789012345678").success).toBe(true);
  });

  it("rejects shorter than 9 digits", () => {
    expect(bankAccountNumberSchema.safeParse("12345678").success).toBe(false);
  });

  it("rejects non-digits", () => {
    expect(bankAccountNumberSchema.safeParse("12345ABCDE").success).toBe(false);
  });
});

describe("bankAccountSchema", () => {
  it("accepts a clean submission", () => {
    const r = bankAccountSchema.safeParse({
      ifsc: "HDFC0001234",
      accountNumber: "987654321012",
      accountHolderName: "Jay Agarwal",
    });
    expect(r.success).toBe(true);
  });

  it("flags every bad field at once", () => {
    const r = bankAccountSchema.safeParse({
      ifsc: "BAD",
      accountNumber: "1",
      accountHolderName: "",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path[0]);
      expect(paths).toEqual(expect.arrayContaining(["ifsc", "accountNumber", "accountHolderName"]));
    }
  });
});
