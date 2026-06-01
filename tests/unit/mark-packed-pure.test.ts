/**
 * Pure formatter tests for the mark-packed flow — Plan P4.C045.
 *
 * The action itself is DB-bound; what's worth covering deterministically
 * is the buyer-facing copy + carrier label that both the action and the
 * order detail UI consume.
 */

import { describe, expect, it } from "vitest";
import { bookingErrorMessage, prettyCarrier } from "@/lib/seller/mark-packed-pure";

describe("bookingErrorMessage", () => {
  it("invalid_input → address-side hint", () => {
    expect(bookingErrorMessage("invalid_input", "ignored")).toContain("Address details");
  });

  it("unserviceable → lane-widen hint", () => {
    expect(bookingErrorMessage("unserviceable", "ignored")).toContain("No carrier serves");
  });

  it("provider_error → echoes raw carrier message", () => {
    expect(bookingErrorMessage("provider_error", "DHL 503")).toContain("DHL 503");
  });
});

describe("prettyCarrier", () => {
  it("maps each known carrier to its brand label", () => {
    expect(prettyCarrier("dhl")).toBe("DHL Express");
    expect(prettyCarrier("fedex")).toBe("FedEx");
    expect(prettyCarrier("indiapost")).toBe("India Post");
    expect(prettyCarrier("xindus")).toBe("Xindus");
    expect(prettyCarrier("mock")).toBe("haat test carrier");
  });

  it("returns the raw value for unknown carriers (forward-compat)", () => {
    expect(prettyCarrier("aramex")).toBe("aramex");
  });
});
