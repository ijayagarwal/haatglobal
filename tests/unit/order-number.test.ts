/**
 * Order-number formatter — the part of `lib/orders/order-number.ts` that
 * doesn't touch the DB. `nextOrderNumber` itself round-trips through a
 * Postgres sequence + is covered by the seller-orders e2e (when we wire
 * one); the pure formatter we pin here.
 *
 * We import only the formatter to avoid pulling `server-only` into the
 * test runner.
 */

import { describe, expect, it } from "vitest";
import { formatOrderNumber, ORDER_NUMBER_PAD } from "@/lib/orders/order-number-format";

describe("formatOrderNumber", () => {
  it("uses the HAT-YYYY-NNNNNN shape", () => {
    expect(formatOrderNumber(2026, 1247)).toBe("HAT-2026-001247");
  });

  it("zero-pads to six digits", () => {
    expect(formatOrderNumber(2026, 1)).toBe("HAT-2026-000001");
    expect(formatOrderNumber(2026, 999_999)).toBe("HAT-2026-999999");
    // Still six chars wide — the pad just doesn't add padding when we've
    // already hit the window.
    expect("HAT-2026-001247".split("-")[2]?.length).toBe(ORDER_NUMBER_PAD);
  });

  it("does NOT truncate above the window — keeps every digit honest", () => {
    // Past the 1M mark we'd overflow the visual budget but never the
    // identifier. Pad only adds; it doesn't trim.
    expect(formatOrderNumber(2026, 1_234_567)).toBe("HAT-2026-1234567");
  });

  it("threads the year through", () => {
    expect(formatOrderNumber(2030, 42)).toBe("HAT-2030-000042");
  });

  it("rejects negative / non-integer sequences loudly", () => {
    expect(() => formatOrderNumber(2026, -1)).toThrow(/non-negative integer/);
    expect(() => formatOrderNumber(2026, 1.5)).toThrow(/non-negative integer/);
  });
});
