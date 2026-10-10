/**
 * Ambassador programme rules — attribution, codes, resale bounds, earnings.
 * Money-affecting rules are pinned with exact paise.
 */

import { describe, expect, it } from "vitest";
import {
  ambassadorCodeFromResaleCode,
  earningsPerUnit,
  effectiveResaleMargin,
  encodeAttributionCookie,
  generateAmbassadorCode,
  generateResaleCode,
  isSelfReferral,
  isValidAmbassadorCode,
  isValidResaleCode,
  isWithinAttributionWindow,
  lineEarnings,
  parseAttributionCookie,
  safeInternalPath,
} from "@/lib/ambassadors/rules";

describe("codes", () => {
  it("builds a readable code from the name, without look-alike letters", () => {
    const code = generateAmbassadorCode("Priya Sharma", () => 0);
    expect(code.startsWith("PRYA")).toBe(true); // I removed
    expect(isValidAmbassadorCode(code)).toBe(true);
    expect(code).not.toMatch(/[01OIL]/);
  });

  it("falls back for names with no Latin letters", () => {
    expect(generateAmbassadorCode("प्रिया", () => 0).startsWith("HAAT")).toBe(true);
  });

  it("embeds the ambassador code in resale codes so the edge can attribute", () => {
    const resale = generateResaleCode("PRYAS7K", () => 0.5);
    expect(isValidResaleCode(resale)).toBe(true);
    expect(ambassadorCodeFromResaleCode(resale)).toBe("PRYAS7K");
    expect(ambassadorCodeFromResaleCode("not-a-code!")).toBeNull();
  });
});

describe("attribution cookie", () => {
  it("round-trips code + issue time", () => {
    const now = new Date("2026-10-01T10:00:00Z");
    const parsed = parseAttributionCookie(encodeAttributionCookie("PRYAS7K", now));
    expect(parsed?.code).toBe("PRYAS7K");
    expect(parsed?.issuedAt.toISOString()).toBe(now.toISOString());
  });

  it("rejects tampered or malformed values", () => {
    expect(parseAttributionCookie("bad code.123")).toBeNull();
    expect(parseAttributionCookie("PRYAS7K.notanumber")).toBeNull();
    expect(parseAttributionCookie(undefined)).toBeNull();
  });

  it("honours the configured window, not the cookie's lifetime", () => {
    const now = new Date("2026-10-31T00:00:00Z");
    expect(isWithinAttributionWindow(new Date("2026-10-02T00:00:00Z"), 30, now)).toBe(true);
    expect(isWithinAttributionWindow(new Date("2026-09-30T00:00:00Z"), 30, now)).toBe(false);
    expect(isWithinAttributionWindow(new Date("2026-09-30T00:00:00Z"), 45, now)).toBe(true);
  });
});

describe("resale margins", () => {
  it("never goes negative and never exceeds the ceiling of the CURRENT list price", () => {
    expect(
      effectiveResaleMargin({
        marginInrMinor: -500,
        listUnitInrMinor: 100_000,
        maxMarginBps: 10_000,
      }),
    ).toBe(0);
    expect(
      effectiveResaleMargin({
        marginInrMinor: 30_000,
        listUnitInrMinor: 100_000,
        maxMarginBps: 10_000,
      }),
    ).toBe(30_000);
    // Maker dropped their price: an old ₹800 margin on a ₹500 piece is capped at 100%.
    expect(
      effectiveResaleMargin({
        marginInrMinor: 80_000,
        listUnitInrMinor: 50_000,
        maxMarginBps: 10_000,
      }),
    ).toBe(50_000);
  });
});

describe("lineEarnings", () => {
  it("pays 15% of the seller price plus the resale margin, per unit × qty", () => {
    expect(
      lineEarnings({
        qty: 2,
        sellerUnitInrMinor: 100_000,
        resaleMarginUnitInrMinor: 25_000,
        commissionBps: 1500,
        discountShare: 0,
      }),
    ).toEqual({
      commissionBaseInrMinor: 200_000,
      commissionInrMinor: 30_000,
      resaleMarginInrMinor: 50_000,
    });
  });

  it("scales both down by the discount share", () => {
    const e = lineEarnings({
      qty: 1,
      sellerUnitInrMinor: 100_000,
      resaleMarginUnitInrMinor: 20_000,
      commissionBps: 1500,
      discountShare: 0.1,
    });
    expect(e.commissionInrMinor).toBe(13_500);
    expect(e.resaleMarginInrMinor).toBe(18_000);
  });

  it("per-unit hint matches one unit's commission", () => {
    expect(earningsPerUnit(100_000, 1500)).toBe(15_000);
  });
});

describe("self-referral", () => {
  const amb = { userId: "u-1", email: "Priya@Example.com" };
  it("blocks the ambassador's own account or email", () => {
    expect(isSelfReferral(amb, { buyerUserId: "u-1", buyerEmail: "x@y.com" })).toBe(true);
    expect(isSelfReferral(amb, { buyerUserId: null, buyerEmail: "priya@example.com " })).toBe(true);
    expect(isSelfReferral(amb, { buyerUserId: "u-2", buyerEmail: "friend@example.com" })).toBe(
      false,
    );
  });
});

describe("safeInternalPath", () => {
  it("only allows same-site paths", () => {
    expect(safeInternalPath("/products/silk-stole")).toBe("/products/silk-stole");
    expect(safeInternalPath("https://evil.example")).toBe("/");
    expect(safeInternalPath("//evil.example")).toBe("/");
    expect(safeInternalPath("/\\evil")).toBe("/");
    expect(safeInternalPath(null)).toBe("/");
  });
});
