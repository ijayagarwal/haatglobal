/**
 * Invite-code redemption boundary — Plan P6.C080.
 *
 * Pin every rule in evaluation order so a future schema tweak
 * doesn't accidentally let a disabled or expired code through.
 */

import { describe, expect, it } from "vitest";
import { decideRedeem, mintCodeString, type RedeemableInviteCode } from "@/lib/invite/redeem";

const NOW = new Date("2026-06-03T12:00:00Z");

function code(overrides: Partial<RedeemableInviteCode> = {}): RedeemableInviteCode {
  return {
    scope: "buyer",
    maxUses: 1,
    usesCount: 0,
    expiresAt: null,
    disabled: false,
    ...overrides,
  };
}

describe("decideRedeem", () => {
  it("accepts a fresh code matching scope", () => {
    expect(decideRedeem(code(), "buyer", NOW)).toEqual({ ok: true });
  });

  it("rejects disabled first (highest priority)", () => {
    const c = code({ disabled: true, expiresAt: new Date(NOW.getTime() - 1000), usesCount: 999 });
    expect(decideRedeem(c, "buyer", NOW)).toEqual({ ok: false, reason: "disabled" });
  });

  it("rejects expired code", () => {
    const c = code({ expiresAt: new Date(NOW.getTime() - 1) });
    expect(decideRedeem(c, "buyer", NOW)).toEqual({ ok: false, reason: "expired" });
  });

  it("accepts a code at the exact expiry boundary as expired", () => {
    const c = code({ expiresAt: NOW });
    expect(decideRedeem(c, "buyer", NOW)).toEqual({ ok: false, reason: "expired" });
  });

  it("accepts when expiresAt is in the future", () => {
    const c = code({ expiresAt: new Date(NOW.getTime() + 1) });
    expect(decideRedeem(c, "buyer", NOW)).toEqual({ ok: true });
  });

  it("rejects exhausted code", () => {
    const c = code({ maxUses: 5, usesCount: 5 });
    expect(decideRedeem(c, "buyer", NOW)).toEqual({ ok: false, reason: "exhausted" });
  });

  it("accepts at usesCount = maxUses - 1", () => {
    const c = code({ maxUses: 5, usesCount: 4 });
    expect(decideRedeem(c, "buyer", NOW)).toEqual({ ok: true });
  });

  it("rejects when scope mismatches", () => {
    expect(decideRedeem(code({ scope: "buyer" }), "seller", NOW)).toEqual({
      ok: false,
      reason: "scope_mismatch",
    });
  });
});

describe("mintCodeString", () => {
  it("returns the requested length", () => {
    expect(mintCodeString(() => 0.5).length).toBe(8);
    expect(mintCodeString(() => 0.5, 12).length).toBe(12);
  });

  it("uses an alphabet without confusable glyphs", () => {
    // Sample many codes; pin that 0, O, 1, I never appear in the alphabet.
    let seq = 0;
    const rand = () => {
      const v = (seq * 0.0173) % 1;
      seq += 1;
      return v;
    };
    for (let i = 0; i < 50; i += 1) {
      const c = mintCodeString(rand, 8);
      expect(c).not.toMatch(/[0O1I]/);
      expect(c).toMatch(/^[A-Z2-9]+$/);
    }
  });

  it("is deterministic given a fixed RNG", () => {
    let seq = 0;
    const rand = () => {
      const v = (seq * 0.0173) % 1;
      seq += 1;
      return v;
    };
    seq = 0;
    const a = mintCodeString(rand);
    seq = 0;
    const b = mintCodeString(rand);
    expect(a).toBe(b);
  });
});
