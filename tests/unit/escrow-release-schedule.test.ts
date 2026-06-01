/**
 * escrowReleaseAt date math — Plan P4.C020.
 *
 * The pure side of P4.C016 (the DB-touching scheduleEscrowReleaseOnDelivery
 * uses Drizzle and is covered by integration tests against the seeded DB).
 */

import { describe, expect, it } from "vitest";
import { ESCROW_RELEASE_WINDOW_DAYS, escrowReleaseAt } from "@/lib/escrow/release-window";

describe("escrowReleaseAt", () => {
  it("adds the default 7-day window", () => {
    const delivered = new Date("2026-06-01T12:00:00Z");
    const release = escrowReleaseAt(delivered);
    expect(release.toISOString()).toBe("2026-06-08T12:00:00.000Z");
  });

  it("accepts a custom window for tests / overrides", () => {
    const delivered = new Date("2026-06-01T00:00:00Z");
    const release = escrowReleaseAt(delivered, 3);
    expect(release.toISOString()).toBe("2026-06-04T00:00:00.000Z");
  });

  it("crosses month boundaries cleanly", () => {
    const delivered = new Date("2026-06-28T00:00:00Z");
    const release = escrowReleaseAt(delivered);
    expect(release.toISOString()).toBe("2026-07-05T00:00:00.000Z");
  });

  it("crosses year boundaries cleanly", () => {
    const delivered = new Date("2026-12-29T00:00:00Z");
    const release = escrowReleaseAt(delivered);
    expect(release.toISOString()).toBe("2027-01-05T00:00:00.000Z");
  });

  it("doesn't mutate the input Date", () => {
    const delivered = new Date("2026-06-01T00:00:00Z");
    const before = delivered.toISOString();
    escrowReleaseAt(delivered);
    expect(delivered.toISOString()).toBe(before);
  });

  it("uses the documented window constant", () => {
    expect(ESCROW_RELEASE_WINDOW_DAYS).toBe(7);
  });
});
