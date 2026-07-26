import { describe, expect, it } from "vitest";
import {
  isMethodAllowedForDestination,
  methodsForDestination,
  type PaymentMethodName,
} from "@/lib/integrations/payment/routing";

const LIVE: PaymentMethodName[] = ["paypal", "razorpay"];

describe("methodsForDestination", () => {
  it("restricts India to Razorpay — domestic rails only", () => {
    expect(methodsForDestination("IN", LIVE)).toEqual(["razorpay"]);
  });

  it("leaves international destinations with the full enabled set", () => {
    expect(methodsForDestination("US", LIVE)).toEqual(["paypal", "razorpay"]);
    expect(methodsForDestination("GB", LIVE)).toEqual(["paypal", "razorpay"]);
    expect(methodsForDestination("AE", LIVE)).toEqual(["paypal", "razorpay"]);
  });

  it("treats a missing country as unrestricted", () => {
    expect(methodsForDestination(null, LIVE)).toEqual(["paypal", "razorpay"]);
    expect(methodsForDestination(undefined, LIVE)).toEqual(["paypal", "razorpay"]);
  });

  it("falls back to the enabled set when the required gateway isn't configured", () => {
    // Dev with PAYMENT_PROVIDER=mock: an empty picker would be a dead
    // checkout, which is worse than a relaxed one.
    expect(methodsForDestination("IN", ["mock"])).toEqual(["mock"]);
    expect(methodsForDestination("IN", ["paypal"])).toEqual(["paypal"]);
  });

  it("returns a copy, never the caller's array", () => {
    const enabled: PaymentMethodName[] = ["paypal", "razorpay"];
    const out = methodsForDestination("US", enabled);
    out.push("mock");
    expect(enabled).toEqual(["paypal", "razorpay"]);
  });
});

describe("isMethodAllowedForDestination", () => {
  it("rejects a foreign gateway on an Indian destination", () => {
    expect(isMethodAllowedForDestination("IN", "paypal", LIVE)).toBe(false);
    expect(isMethodAllowedForDestination("IN", "stripe", LIVE)).toBe(false);
  });

  it("allows Razorpay into India", () => {
    expect(isMethodAllowedForDestination("IN", "razorpay", LIVE)).toBe(true);
  });

  it("allows either gateway internationally", () => {
    expect(isMethodAllowedForDestination("US", "paypal", LIVE)).toBe(true);
    expect(isMethodAllowedForDestination("US", "razorpay", LIVE)).toBe(true);
  });

  it("always allows mock — it never moves money", () => {
    expect(isMethodAllowedForDestination("IN", "mock", LIVE)).toBe(true);
    expect(isMethodAllowedForDestination("US", "mock", ["razorpay"])).toBe(true);
  });

  it("rejects a gateway that isn't enabled at all", () => {
    expect(isMethodAllowedForDestination("US", "stripe", LIVE)).toBe(false);
  });
});
