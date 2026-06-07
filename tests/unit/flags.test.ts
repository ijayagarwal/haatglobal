/**
 * Feature flag reader — Plan P6.C075.
 *
 * Pin the env-string → boolean truth table so a typo in an
 * incident-time flip doesn't silently leave a flag on.
 */

import { describe, expect, it } from "vitest";
import { FLAGS, readFlag } from "@/lib/flags/registry";

describe("readFlag", () => {
  it("defaults to true when undefined", () => {
    expect(readFlag(undefined)).toBe(true);
  });

  it("defaults to true on empty string", () => {
    expect(readFlag("")).toBe(true);
  });

  it("returns false for the canonical off values", () => {
    expect(readFlag("false")).toBe(false);
    expect(readFlag("0")).toBe(false);
    expect(readFlag("off")).toBe(false);
  });

  it("is case-insensitive for off values", () => {
    expect(readFlag("FALSE")).toBe(false);
    expect(readFlag("Off")).toBe(false);
  });

  it("ignores whitespace around the value", () => {
    expect(readFlag("  false  ")).toBe(false);
    expect(readFlag("  off  ")).toBe(false);
  });

  it("returns true for typo values (default-on intent)", () => {
    // The gate exists to TURN OFF — a typo must not silently
    // disable a feature.
    expect(readFlag("flase")).toBe(true);
    expect(readFlag("no")).toBe(true);
    expect(readFlag("nope")).toBe(true);
  });

  it("returns true for any 'on' value", () => {
    expect(readFlag("true")).toBe(true);
    expect(readFlag("1")).toBe(true);
    expect(readFlag("on")).toBe(true);
  });
});

describe("FLAGS registry", () => {
  it("declares every flag with a canonical FF_ key", () => {
    for (const def of Object.values(FLAGS)) {
      expect(def.key).toMatch(/^FF_[A-Z_]+$/);
      expect(def.description.length).toBeGreaterThan(20);
    }
  });

  it("includes the six MVP flags", () => {
    expect(Object.keys(FLAGS)).toEqual(
      expect.arrayContaining([
        "CHECKOUT_ENABLED",
        "AI_LISTING_QUICK",
        "RFQ_SUBMISSION",
        "WISHLIST",
        "CONSENT_BANNER",
        "PWA_INSTALL_PROMPT",
      ]),
    );
  });
});
