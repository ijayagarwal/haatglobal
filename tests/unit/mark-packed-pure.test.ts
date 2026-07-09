/**
 * Pure helper tests for the mark-packed flow — Plan P4.C045, reworked
 * for seller-entered tracking.
 *
 * The action itself is DB-bound; what's worth covering deterministically
 * is the carrier label both the action and the order detail UI consume,
 * plus the tracking-ID validation that gates what the buyer gets emailed.
 */

import { describe, expect, it } from "vitest";
import {
  isSellerCarrier,
  prettyCarrier,
  SELLER_CARRIERS,
  validateTrackingId,
} from "@/lib/seller/mark-packed-pure";

describe("prettyCarrier", () => {
  it("maps each seller-selectable carrier to its brand label", () => {
    expect(prettyCarrier("dhl")).toBe("DHL Express");
    expect(prettyCarrier("fedex")).toBe("FedEx");
    expect(prettyCarrier("ups")).toBe("UPS");
    expect(prettyCarrier("aramex")).toBe("Aramex");
    expect(prettyCarrier("indiapost")).toBe("India Post");
    expect(prettyCarrier("delhivery")).toBe("Delhivery");
    expect(prettyCarrier("bluedart")).toBe("Blue Dart");
    expect(prettyCarrier("dtdc")).toBe("DTDC");
    expect(prettyCarrier("other")).toBe("Courier");
  });

  it("keeps labels for legacy/integration carriers", () => {
    expect(prettyCarrier("xindus")).toBe("Xindus");
    expect(prettyCarrier("mock")).toBe("haat test carrier");
  });

  it("returns the raw value for unknown carriers (forward-compat)", () => {
    expect(prettyCarrier("some-new-carrier")).toBe("some-new-carrier");
  });

  it("every SELLER_CARRIERS entry has a non-raw label", () => {
    for (const c of SELLER_CARRIERS) {
      expect(prettyCarrier(c)).not.toBe(c);
    }
  });
});

describe("isSellerCarrier", () => {
  it("accepts every listed carrier and rejects everything else", () => {
    for (const c of SELLER_CARRIERS) expect(isSellerCarrier(c)).toBe(true);
    expect(isSellerCarrier("mock")).toBe(false);
    expect(isSellerCarrier("xindus")).toBe(false);
    expect(isSellerCarrier("")).toBe(false);
    expect(isSellerCarrier("DHL")).toBe(false);
  });
});

describe("validateTrackingId", () => {
  it("accepts a plain numeric AWB and uppercases letters", () => {
    expect(validateTrackingId("7798339175")).toEqual({ ok: true, awb: "7798339175" });
    expect(validateTrackingId("ey123456789in")).toEqual({ ok: true, awb: "EY123456789IN" });
  });

  it("collapses whitespace the way carriers print AWBs in blocks", () => {
    expect(validateTrackingId(" 7798 3391 75 ")).toEqual({ ok: true, awb: "7798339175" });
  });

  it("allows dashes", () => {
    expect(validateTrackingId("1Z-999-AA1-01")).toEqual({ ok: true, awb: "1Z-999-AA1-01" });
  });

  it("rejects empty and non-string input", () => {
    expect(validateTrackingId("").ok).toBe(false);
    expect(validateTrackingId("   ").ok).toBe(false);
    expect(validateTrackingId(null).ok).toBe(false);
    expect(validateTrackingId(undefined).ok).toBe(false);
  });

  it("rejects too-short and too-long values", () => {
    expect(validateTrackingId("12345").ok).toBe(false);
    expect(validateTrackingId("A".repeat(41)).ok).toBe(false);
    expect(validateTrackingId("123456").ok).toBe(true);
    expect(validateTrackingId("A".repeat(40)).ok).toBe(true);
  });

  it("rejects values with symbols or unicode", () => {
    expect(validateTrackingId("7798#39175").ok).toBe(false);
    expect(validateTrackingId("77983&9175").ok).toBe(false);
    expect(validateTrackingId("७७९८३३९१७५").ok).toBe(false);
  });
});
