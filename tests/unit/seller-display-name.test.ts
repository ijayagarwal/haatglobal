import { describe, expect, it } from "vitest";
import {
  ANONYMOUS_SELLER_LABEL,
  sellerDisplayName,
  sellerDisplayNameOrNull,
} from "@/lib/seller/display-name";

describe("sellerDisplayName", () => {
  it("prefers the business name over the owner's personal name", () => {
    // The bug this helper exists to prevent: buyers saw "Neelkanth Sharma"
    // on a shop that trades as "Neelkanth Handlooms".
    expect(
      sellerDisplayName({ businessName: "Neelkanth Handlooms", personalName: "Neelkanth Sharma" }),
    ).toBe("Neelkanth Handlooms");
  });

  it("falls back to the personal name when there is no business name", () => {
    expect(sellerDisplayName({ businessName: null, personalName: "Asha Devi" })).toBe("Asha Devi");
  });

  it("treats whitespace-only names as absent", () => {
    // A business name of "   " is how this silently regressed in the DB.
    expect(sellerDisplayName({ businessName: "   ", personalName: "Asha Devi" })).toBe("Asha Devi");
  });

  it("falls back to the placeholder when nothing is set", () => {
    expect(sellerDisplayName({})).toBe(ANONYMOUS_SELLER_LABEL);
    expect(sellerDisplayName({ businessName: null, personalName: null })).toBe(
      ANONYMOUS_SELLER_LABEL,
    );
  });

  it("returns null instead of a placeholder in the OrNull variant", () => {
    // Callers writing structured data need absence, not an invented value.
    expect(sellerDisplayNameOrNull({})).toBeNull();
    expect(sellerDisplayNameOrNull({ businessName: "  " })).toBeNull();
    expect(sellerDisplayNameOrNull({ businessName: "Bagru Prints" })).toBe("Bagru Prints");
  });
});
