/**
 * Fixed-window rate limiter — Plan P4.C085.
 *
 * Tests pin the window boundary (inclusive on the budget side) +
 * the namespace isolation (a login flood doesn't burn a buyer's
 * signup budget).
 */

import { afterEach, describe, expect, it } from "vitest";
import { _resetRateLimitForTests, checkRateLimit } from "@/lib/security/rate-limit";

afterEach(() => _resetRateLimitForTests());

describe("checkRateLimit", () => {
  it("allows up to the limit, then blocks", () => {
    for (let i = 0; i < 5; i++) {
      const v = checkRateLimit({ namespace: "test", key: "1.1.1.1", limit: 5, windowSeconds: 300 });
      expect(v.ok).toBe(true);
    }
    const sixth = checkRateLimit({
      namespace: "test",
      key: "1.1.1.1",
      limit: 5,
      windowSeconds: 300,
    });
    expect(sixth.ok).toBe(false);
    if (!sixth.ok) expect(sixth.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("isolates by namespace — signup flood doesn't burn login budget", () => {
    for (let i = 0; i < 5; i++) {
      checkRateLimit({ namespace: "signup", key: "1.1.1.1", limit: 5, windowSeconds: 300 });
    }
    const login = checkRateLimit({
      namespace: "login",
      key: "1.1.1.1",
      limit: 5,
      windowSeconds: 300,
    });
    expect(login.ok).toBe(true);
  });

  it("isolates by key — one buyer's flood doesn't lock out another", () => {
    for (let i = 0; i < 5; i++) {
      checkRateLimit({ namespace: "test", key: "1.1.1.1", limit: 5, windowSeconds: 300 });
    }
    const other = checkRateLimit({
      namespace: "test",
      key: "2.2.2.2",
      limit: 5,
      windowSeconds: 300,
    });
    expect(other.ok).toBe(true);
  });

  it("resets after the window elapses", () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 5; i++) {
      checkRateLimit({ namespace: "t", key: "k", limit: 5, windowSeconds: 60, now: t0 });
    }
    const blocked = checkRateLimit({
      namespace: "t",
      key: "k",
      limit: 5,
      windowSeconds: 60,
      now: t0 + 30_000,
    });
    expect(blocked.ok).toBe(false);
    const afterWindow = checkRateLimit({
      namespace: "t",
      key: "k",
      limit: 5,
      windowSeconds: 60,
      now: t0 + 60_001,
    });
    expect(afterWindow.ok).toBe(true);
  });

  it("returns remaining count on each ok", () => {
    const first = checkRateLimit({
      namespace: "t",
      key: "k",
      limit: 3,
      windowSeconds: 300,
    });
    expect(first.ok).toBe(true);
    if (first.ok) expect(first.remaining).toBe(2);
    const second = checkRateLimit({
      namespace: "t",
      key: "k",
      limit: 3,
      windowSeconds: 300,
    });
    if (second.ok) expect(second.remaining).toBe(1);
    const third = checkRateLimit({
      namespace: "t",
      key: "k",
      limit: 3,
      windowSeconds: 300,
    });
    if (third.ok) expect(third.remaining).toBe(0);
  });

  it("retryAfter is at least 1 second even at the boundary", () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 5; i++) {
      checkRateLimit({ namespace: "t", key: "k", limit: 5, windowSeconds: 1, now: t0 });
    }
    const verdict = checkRateLimit({
      namespace: "t",
      key: "k",
      limit: 5,
      windowSeconds: 1,
      now: t0 + 500,
    });
    expect(verdict.ok).toBe(false);
    if (!verdict.ok) expect(verdict.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
