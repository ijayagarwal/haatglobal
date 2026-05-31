import { describe, expect, it } from "vitest";
import { cardSchema, isExpiryFuture } from "@/lib/checkout/card-schema";

const VALID = {
  holderName: "Ananya Iyer",
  cardNumber: "4242 4242 4242 4242",
  expiry: "08/29",
  cvc: "123",
  postalCode: "11201",
};

describe("cardSchema", () => {
  it("accepts a well-formed card and normalises the spaces / expiry", () => {
    const r = cardSchema.safeParse(VALID);
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.cardNumber).toBe("4242424242424242");
    expect(r.data.expMonth).toBe(8);
    expect(r.data.expYear).toBe(2029);
  });

  it("requires every field", () => {
    const r = cardSchema.safeParse({
      ...VALID,
      holderName: "",
      cardNumber: "",
      expiry: "",
      cvc: "",
      postalCode: "",
    });
    expect(r.success).toBe(false);
    if (r.success) return;
    const paths = new Set(r.error.issues.map((i) => i.path.join(".")));
    expect(paths.has("holderName")).toBe(true);
    expect(paths.has("cardNumber")).toBe(true);
    expect(paths.has("expiry")).toBe(true);
    expect(paths.has("cvc")).toBe(true);
    expect(paths.has("postalCode")).toBe(true);
  });

  it("rejects non-numeric card numbers", () => {
    expect(cardSchema.safeParse({ ...VALID, cardNumber: "4242abcd424242" }).success).toBe(false);
  });

  it("rejects card numbers under 12 or over 19 digits", () => {
    expect(cardSchema.safeParse({ ...VALID, cardNumber: "12345" }).success).toBe(false);
    expect(cardSchema.safeParse({ ...VALID, cardNumber: "1".repeat(20) }).success).toBe(false);
  });

  it("rejects malformed expiries", () => {
    expect(cardSchema.safeParse({ ...VALID, expiry: "13/29" }).success).toBe(false);
    expect(cardSchema.safeParse({ ...VALID, expiry: "8/29" }).success).toBe(false);
    expect(cardSchema.safeParse({ ...VALID, expiry: "08/2029" }).success).toBe(false);
  });

  it("rejects expired cards", () => {
    // Picking a year clearly in the past; isExpiryFuture validated below.
    const r = cardSchema.safeParse({ ...VALID, expiry: "01/20" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(r.error.issues.some((i) => i.path[0] === "expiry")).toBe(true);
  });

  it("rejects CVCs outside 3-4 digits", () => {
    expect(cardSchema.safeParse({ ...VALID, cvc: "12" }).success).toBe(false);
    expect(cardSchema.safeParse({ ...VALID, cvc: "12345" }).success).toBe(false);
    expect(cardSchema.safeParse({ ...VALID, cvc: "12a" }).success).toBe(false);
  });

  it("strips spaces from card numbers before validating length", () => {
    const r = cardSchema.safeParse({
      ...VALID,
      cardNumber: "  4242  4242  4242  4242  ",
    });
    expect(r.success).toBe(true);
  });
});

describe("isExpiryFuture", () => {
  it("treats the last day of the expiry month as still valid", () => {
    const lastDay = new Date(Date.UTC(2029, 7, 31, 23, 59, 59)); // 2029-08-31
    expect(isExpiryFuture(8, 2029, lastDay)).toBe(true);
  });

  it("flags expired the first day of the month AFTER expiry", () => {
    const dayAfter = new Date(Date.UTC(2029, 8, 1)); // 2029-09-01
    expect(isExpiryFuture(8, 2029, dayAfter)).toBe(false);
  });

  it("rolls Dec correctly", () => {
    const lastDay = new Date(Date.UTC(2029, 11, 31, 23, 59, 59));
    expect(isExpiryFuture(12, 2029, lastDay)).toBe(true);
    const next = new Date(Date.UTC(2030, 0, 1));
    expect(isExpiryFuture(12, 2029, next)).toBe(false);
  });

  it("rejects nonsense months/years up front", () => {
    expect(isExpiryFuture(0, 2029)).toBe(false);
    expect(isExpiryFuture(13, 2029)).toBe(false);
    expect(isExpiryFuture(8, 1990)).toBe(false);
  });
});
