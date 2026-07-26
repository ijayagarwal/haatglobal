import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SLOTS, paginationWindow, totalPagesFor } from "@/lib/buyer/pagination";

describe("totalPagesFor", () => {
  it("divides and rounds up", () => {
    expect(totalPagesFor(48, 24)).toBe(2);
    expect(totalPagesFor(49, 24)).toBe(3);
    expect(totalPagesFor(1, 24)).toBe(1);
  });

  it("never returns zero pages — an empty grid is still page 1 of 1", () => {
    expect(totalPagesFor(0, 24)).toBe(1);
    expect(totalPagesFor(-5, 24)).toBe(1);
  });

  it("guards a zero/negative page size instead of dividing by zero", () => {
    expect(totalPagesFor(100, 0)).toBe(1);
    expect(totalPagesFor(100, -3)).toBe(1);
  });
});

describe("paginationWindow", () => {
  it("lists every page when they all fit", () => {
    expect(paginationWindow(3, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(paginationWindow(1, 1)).toEqual([1]);
  });

  it("collapses the tail when the current page is near the start", () => {
    expect(paginationWindow(1, 10)).toEqual([1, 2, 3, 4, 5, "ellipsis", 10]);
    expect(paginationWindow(2, 10)).toEqual([1, 2, 3, 4, 5, "ellipsis", 10]);
  });

  it("collapses the head when the current page is near the end", () => {
    expect(paginationWindow(10, 10)).toEqual([1, "ellipsis", 6, 7, 8, 9, 10]);
    expect(paginationWindow(9, 10)).toEqual([1, "ellipsis", 6, 7, 8, 9, 10]);
  });

  it("collapses both ends in the middle", () => {
    expect(paginationWindow(6, 12)).toEqual([1, "ellipsis", 5, 6, 7, "ellipsis", 12]);
  });

  it("always includes the first and last page so either end is one click away", () => {
    for (const page of [1, 2, 7, 25, 49, 50]) {
      const slots = paginationWindow(page, 50);
      expect(slots[0]).toBe(1);
      expect(slots[slots.length - 1]).toBe(50);
    }
  });

  it("always contains the current page", () => {
    for (const page of [1, 3, 8, 15, 20]) {
      expect(paginationWindow(page, 20)).toContain(page);
    }
  });

  it("keeps a constant width so the control doesn't jitter while paging", () => {
    const widths = new Set<number>();
    for (let page = 1; page <= 30; page++) {
      widths.add(paginationWindow(page, 30).length);
    }
    expect(widths).toEqual(new Set([DEFAULT_PAGE_SLOTS]));
  });

  it("clamps an out-of-range current page instead of inventing slots", () => {
    expect(paginationWindow(0, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(paginationWindow(99, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("honours a custom slot count, clamping absurdly small values", () => {
    expect(paginationWindow(10, 40, 5)).toHaveLength(5);
    expect(paginationWindow(10, 40, 2)).toHaveLength(5);
    expect(paginationWindow(10, 40, 9)).toHaveLength(9);
  });

  it("never emits two ellipses in a row", () => {
    for (let page = 1; page <= 40; page++) {
      const slots = paginationWindow(page, 40);
      for (let i = 1; i < slots.length; i++) {
        expect(slots[i] === "ellipsis" && slots[i - 1] === "ellipsis").toBe(false);
      }
    }
  });

  it("emits strictly ascending page numbers", () => {
    for (let page = 1; page <= 40; page++) {
      const numbers = paginationWindow(page, 40).filter((s): s is number => s !== "ellipsis");
      const sorted = [...numbers].sort((a, b) => a - b);
      expect(numbers).toEqual(sorted);
      expect(new Set(numbers).size).toBe(numbers.length);
    }
  });
});
