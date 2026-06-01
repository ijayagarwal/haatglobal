/**
 * Sentry breadcrumb ring buffer — Plan P4.C090.
 *
 * Pins the FIFO-with-cap behaviour so a noisy request doesn't blow
 * a stale breadcrumb up into a captureException seconds later.
 */

import { afterEach, describe, expect, it } from "vitest";
import {
  _clearBreadcrumbsForTests,
  addBreadcrumb,
  recentBreadcrumbs,
} from "@/lib/observability/capture";

afterEach(() => _clearBreadcrumbsForTests());

describe("breadcrumbs", () => {
  it("records in FIFO order", () => {
    addBreadcrumb({ category: "auth", message: "signin attempt" });
    addBreadcrumb({ category: "auth", message: "signin success" });
    const trail = recentBreadcrumbs();
    expect(trail.map((c) => c.message)).toEqual(["signin attempt", "signin success"]);
  });

  it("caps at 32 entries — oldest first out", () => {
    for (let i = 0; i < 40; i++) {
      addBreadcrumb({ category: "test", message: `crumb-${i}` });
    }
    const trail = recentBreadcrumbs();
    expect(trail).toHaveLength(32);
    expect(trail[0]?.message).toBe("crumb-8");
    expect(trail.at(-1)?.message).toBe("crumb-39");
  });

  it("stamps an ISO8601 `at` on each crumb", () => {
    addBreadcrumb({ category: "test", message: "tick" });
    const crumb = recentBreadcrumbs()[0];
    expect(crumb?.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
