// @vitest-environment node
// Schema validation only — no DB / network.

import { describe, expect, it } from "vitest";
import { repStartOnboardingSchema } from "@/lib/field-rep/schemas";

describe("repStartOnboardingSchema", () => {
  it("accepts a clean trio of seller details", () => {
    const r = repStartOnboardingSchema.safeParse({
      sellerEmail: "priya@example.in",
      sellerName: "Priya Sharma",
      sellerPhone: "9876543210",
    });
    expect(r.success).toBe(true);
  });

  it("rejects an obviously bad email", () => {
    const r = repStartOnboardingSchema.safeParse({
      sellerEmail: "nope",
      sellerName: "Priya Sharma",
      sellerPhone: "9876543210",
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path[0]).toBe("sellerEmail");
  });

  it("rejects a too-short name", () => {
    const r = repStartOnboardingSchema.safeParse({
      sellerEmail: "p@example.in",
      sellerName: "P",
      sellerPhone: "9876543210",
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path[0]).toBe("sellerName");
  });

  it("rejects a non-Indian-mobile phone", () => {
    const r = repStartOnboardingSchema.safeParse({
      sellerEmail: "p@example.in",
      sellerName: "Priya Sharma",
      sellerPhone: "5511111111", // starts with 5 — landline-class
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path[0]).toBe("sellerPhone");
  });

  it("accepts the +91 prefix on the phone", () => {
    const r = repStartOnboardingSchema.safeParse({
      sellerEmail: "p@example.in",
      sellerName: "Priya Sharma",
      sellerPhone: "+919876543210",
    });
    expect(r.success).toBe(true);
  });

  it("collects every failure in one shot", () => {
    const r = repStartOnboardingSchema.safeParse({
      sellerEmail: "x",
      sellerName: "",
      sellerPhone: "1",
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path[0]);
      expect(paths).toEqual(expect.arrayContaining(["sellerEmail", "sellerName", "sellerPhone"]));
    }
  });
});
