/**
 * Hard-purge window — Plan P6.C065.
 *
 * Pins the 90-day GDPR / DPDP hard-purge boundary so a clock
 * tweak or off-by-one doesn't accidentally erase a user inside
 * their dispute window.
 */

import { describe, expect, it } from "vitest";
import { isPurgeDue, PURGE_AFTER_DAYS, purgeDueAt } from "@/lib/compliance/purge-window";

const NOW = new Date("2026-06-03T12:00:00Z").getTime();
const DAY_MS = 24 * 60 * 60 * 1000;

describe("isPurgeDue", () => {
  it("never purges an active (not soft-deleted) row", () => {
    expect(isPurgeDue({ deletedAt: null }, new Date(NOW))).toBe(false);
  });

  it("does not purge same-day deletions", () => {
    expect(isPurgeDue({ deletedAt: new Date(NOW) }, new Date(NOW))).toBe(false);
  });

  it("does not purge at day 89 (one before the window)", () => {
    const deletedAt = new Date(NOW - 89 * DAY_MS);
    expect(isPurgeDue({ deletedAt }, new Date(NOW))).toBe(false);
  });

  it("holds at the exact 90-day boundary (defense against same-day disputes)", () => {
    const deletedAt = new Date(NOW - 90 * DAY_MS);
    expect(isPurgeDue({ deletedAt }, new Date(NOW))).toBe(false);
  });

  it("flips to purge-due just past 90 days", () => {
    const deletedAt = new Date(NOW - 90 * DAY_MS - 1);
    expect(isPurgeDue({ deletedAt }, new Date(NOW))).toBe(true);
  });

  it("stays purge-due well past the window", () => {
    const deletedAt = new Date(NOW - 365 * DAY_MS);
    expect(isPurgeDue({ deletedAt }, new Date(NOW))).toBe(true);
  });

  it("never purges a future deletedAt (clock skew defense)", () => {
    const deletedAt = new Date(NOW + DAY_MS);
    expect(isPurgeDue({ deletedAt }, new Date(NOW))).toBe(false);
  });
});

describe("purgeDueAt", () => {
  it("returns deletedAt + 90 days", () => {
    const deletedAt = new Date("2026-06-03T12:00:00Z");
    const due = purgeDueAt(deletedAt);
    expect(due.toISOString()).toBe("2026-09-01T12:00:00.000Z");
  });
});

describe("exported constants", () => {
  it("PURGE_AFTER_DAYS is 90", () => {
    expect(PURGE_AFTER_DAYS).toBe(90);
  });
});
