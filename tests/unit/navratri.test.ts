// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  daysUntilNavratri,
  indiaDateKey,
  isNavratriLive,
  NAVRATRI_NIGHTS,
  navratriNightOn,
  nightDateLabel,
  shelfPattern,
} from "@/lib/festive/navratri";

const ist = (local: string) => new Date(`${local}+05:30`);

describe("Navratri clock (India time)", () => {
  it("is on for the lead-in and the nine nights, and off the moment night nine ends", () => {
    expect(isNavratriLive(ist("2026-09-27T23:59:59"))).toBe(false);
    expect(isNavratriLive(ist("2026-10-10T12:00:00"))).toBe(true);
    expect(isNavratriLive(ist("2026-10-19T23:59:59"))).toBe(true);
    expect(isNavratriLive(ist("2026-10-20T00:00:00"))).toBe(false);
    expect(isNavratriLive(ist("2027-01-01T00:00:00"))).toBe(false);
  });

  it("knows tonight's night by the date in India, wherever the buyer is", () => {
    // 11 Oct 00:30 IST is still 10 Oct in New York — but it's night one.
    const night1 = ist("2026-10-11T00:30:00");
    expect(indiaDateKey(night1)).toBe("2026-10-11");
    expect(navratriNightOn(night1)?.goddess).toBe("Shailaputri");
    expect(navratriNightOn(ist("2026-10-19T22:00:00"))?.night).toBe(9);
    expect(navratriNightOn(ist("2026-10-10T22:00:00"))).toBeNull();
    expect(navratriNightOn(ist("2026-10-20T09:00:00"))).toBeNull();
  });

  it("counts down to the first night", () => {
    expect(daysUntilNavratri(ist("2026-10-10T10:00:00"))).toBe(1);
    expect(daysUntilNavratri(ist("2026-10-04T23:00:00"))).toBe(7);
    expect(daysUntilNavratri(ist("2026-10-13T10:00:00"))).toBe(0);
  });

  it("has nine consecutive nights in order, Sunday 11 to Monday 19 October", () => {
    expect(NAVRATRI_NIGHTS).toHaveLength(9);
    NAVRATRI_NIGHTS.forEach((n, i) => {
      expect(n.night).toBe(i + 1);
      expect(n.date).toBe(`2026-10-${String(11 + i).padStart(2, "0")}`);
    });
    expect(nightDateLabel("2026-10-11")).toBe("Sun 11 Oct");
    expect(nightDateLabel("2026-10-19")).toBe("Mon 19 Oct");
  });
});

describe("shelfPattern", () => {
  it("builds a whole-word Postgres regex with plurals and phrases", () => {
    expect(shelfPattern(["bangle", "mirror work"])).toBe(
      "\\m(bangle|mirror[ -]?work)(s|es|ware)?\\M",
    );
  });
});
