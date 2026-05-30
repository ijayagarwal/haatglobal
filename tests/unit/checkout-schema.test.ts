import { describe, expect, it } from "vitest";
import { buildCheckoutDefaults, type CheckoutInput, checkoutSchema } from "@/lib/checkout/schema";

function valid(overrides: Partial<CheckoutInput> = {}): CheckoutInput {
  return {
    contact: { email: "ananya@example.com", phone: "" },
    shipTo: {
      fullName: "Ananya Iyer",
      line1: "12 Maple Street",
      line2: "",
      city: "Brooklyn",
      region: "NY",
      postalCode: "11201",
      country: "US",
    },
    shippingOption: "standard",
    ...overrides,
  };
}

describe("checkoutSchema", () => {
  it("accepts a fully-filled checkout for a supported destination", () => {
    expect(checkoutSchema.safeParse(valid()).success).toBe(true);
  });

  it("rejects an empty email with a helpful message", () => {
    const result = checkoutSchema.safeParse(valid({ contact: { email: "" } }));
    expect(result.success).toBe(false);
    if (result.success) return;
    const issue = result.error.issues.find((i) => i.path.join(".") === "contact.email");
    expect(issue?.message).toBe("Email is required");
  });

  it("rejects an obviously malformed email", () => {
    const result = checkoutSchema.safeParse(valid({ contact: { email: "not-an-email" } }));
    expect(result.success).toBe(false);
  });

  it("rejects a destination outside the allow-list", () => {
    // ZW is an ISO code but not in CHECKOUT_COUNTRIES.
    const result = checkoutSchema.safeParse(
      valid({
        shipTo: { ...valid().shipTo, country: "ZW" as never },
      }),
    );
    expect(result.success).toBe(false);
  });

  it("requires every address field (recipient, line1, city, region, postal)", () => {
    const empty = valid({
      shipTo: {
        ...valid().shipTo,
        fullName: "",
        line1: "",
        city: "",
        region: "",
        postalCode: "",
      },
    });
    const result = checkoutSchema.safeParse(empty);
    expect(result.success).toBe(false);
    if (result.success) return;
    const paths = new Set(result.error.issues.map((i) => i.path.join(".")));
    expect(paths.has("shipTo.fullName")).toBe(true);
    expect(paths.has("shipTo.line1")).toBe(true);
    expect(paths.has("shipTo.city")).toBe(true);
    expect(paths.has("shipTo.region")).toBe(true);
    expect(paths.has("shipTo.postalCode")).toBe(true);
  });

  it("accepts a blank line2 / phone (both optional)", () => {
    const input = valid({
      contact: { email: "buyer@example.com", phone: "" },
      shipTo: { ...valid().shipTo, line2: "" },
    });
    expect(checkoutSchema.safeParse(input).success).toBe(true);
  });

  it("trims whitespace before validating string fields", () => {
    const input = valid({
      contact: { email: "  buyer@example.com  " },
      shipTo: {
        ...valid().shipTo,
        fullName: "  Ananya Iyer  ",
        city: " Brooklyn ",
      },
    });
    const result = checkoutSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.contact.email).toBe("buyer@example.com");
    expect(result.data.shipTo.fullName).toBe("Ananya Iyer");
  });

  it("only accepts the two known shipping options", () => {
    expect(checkoutSchema.safeParse(valid({ shippingOption: "express" })).success).toBe(true);
    expect(checkoutSchema.safeParse(valid({ shippingOption: "overnight" as never })).success).toBe(
      false,
    );
  });
});

describe("buildCheckoutDefaults", () => {
  it("seeds country from the argument, leaves the rest blank, defaults shipping to standard", () => {
    const d = buildCheckoutDefaults("GB");
    expect(d.shipTo.country).toBe("GB");
    expect(d.shippingOption).toBe("standard");
    expect(d.contact.email).toBe("");
    expect(d.shipTo.line1).toBe("");
  });
});
