/**
 * A2HS install-gate — Plan P6.C040.
 *
 * Pins the rule: prompt when ≥2 sessions AND not dismissed within
 * the last 30 days. Boundary cases (exactly 2 sessions, exactly
 * 30 days since dismiss) are part of the contract.
 */

import { describe, expect, it } from "vitest";
import {
  DISMISS_TTL_DAYS,
  MIN_SESSIONS_FOR_PROMPT,
  shouldShowInstallPrompt,
} from "@/lib/pwa/install-gate";

const NOW = new Date("2026-06-03T12:00:00Z").getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

describe("shouldShowInstallPrompt — session-count gate", () => {
  it("hides on the very first session", () => {
    expect(shouldShowInstallPrompt({ sessionCount: 1, dismissedAt: null }, NOW)).toBe(false);
  });

  it("shows at exactly MIN_SESSIONS_FOR_PROMPT (2)", () => {
    expect(MIN_SESSIONS_FOR_PROMPT).toBe(2);
    expect(shouldShowInstallPrompt({ sessionCount: 2, dismissedAt: null }, NOW)).toBe(true);
  });

  it("shows for high session counts", () => {
    expect(shouldShowInstallPrompt({ sessionCount: 47, dismissedAt: null }, NOW)).toBe(true);
  });
});

describe("shouldShowInstallPrompt — dismissal TTL", () => {
  it("hides immediately after a dismiss", () => {
    expect(shouldShowInstallPrompt({ sessionCount: 3, dismissedAt: NOW - 60_000 }, NOW)).toBe(
      false,
    );
  });

  it("hides one day before the TTL elapses", () => {
    const dismissedAt = NOW - (DISMISS_TTL_DAYS - 1) * DAY_MS;
    expect(shouldShowInstallPrompt({ sessionCount: 3, dismissedAt }, NOW)).toBe(false);
  });

  it("returns to showing exactly at the TTL boundary", () => {
    const dismissedAt = NOW - DISMISS_TTL_DAYS * DAY_MS;
    expect(shouldShowInstallPrompt({ sessionCount: 3, dismissedAt }, NOW)).toBe(true);
  });

  it("keeps showing well past the TTL", () => {
    const dismissedAt = NOW - 90 * DAY_MS;
    expect(shouldShowInstallPrompt({ sessionCount: 3, dismissedAt }, NOW)).toBe(true);
  });
});

describe("shouldShowInstallPrompt — both gates compose", () => {
  it("session-count gate dominates a fresh dismiss", () => {
    // Even if dismiss-TTL is satisfied, low session count still hides.
    expect(shouldShowInstallPrompt({ sessionCount: 1, dismissedAt: null }, NOW)).toBe(false);
  });

  it("dismiss-TTL gate dominates a high session count", () => {
    // Visitor accepted hint they don't want to be asked.
    expect(shouldShowInstallPrompt({ sessionCount: 50, dismissedAt: NOW - 60_000 }, NOW)).toBe(
      false,
    );
  });
});

describe("exported constants", () => {
  it("DISMISS_TTL_DAYS is 30", () => {
    expect(DISMISS_TTL_DAYS).toBe(30);
  });
});
