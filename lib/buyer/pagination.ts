/**
 * Pure pagination maths — the page-number window shared by /search, /c/[slug]
 * and any other paged grid.
 *
 * Kept off the DB + React stacks so it's unit-testable on its own and safe to
 * import from a client component.
 *
 * The window always shows the first and last page (so a buyer can jump to
 * either end from anywhere) and a run of pages around the current one, with
 * "…" standing in for the gaps. Total slots stay constant as you page through,
 * so the control doesn't jitter under the thumb.
 */

export type PageSlot = number | "ellipsis";

/** How many numbered slots the control renders (excluding prev/next). */
export const DEFAULT_PAGE_SLOTS = 7;

export function totalPagesFor(totalItems: number, pageSize: number): number {
  if (pageSize <= 0) return 1;
  if (totalItems <= 0) return 1;
  return Math.ceil(totalItems / pageSize);
}

/**
 * The page numbers to render, with ellipsis markers.
 *
 *   paginationWindow(1, 10)  → [1, 2, 3, 4, 5, "ellipsis", 10]
 *   paginationWindow(6, 10)  → [1, "ellipsis", 5, 6, 7, "ellipsis", 10]
 *   paginationWindow(10, 10) → [1, "ellipsis", 6, 7, 8, 9, 10]
 *   paginationWindow(3, 5)   → [1, 2, 3, 4, 5]
 *
 * `slots` is the maximum number of entries returned (numbers + ellipses).
 * Values below 5 are clamped — under that there's no room for both ends
 * plus a moving middle, and the control stops being useful.
 */
export function paginationWindow(
  current: number,
  total: number,
  slots: number = DEFAULT_PAGE_SLOTS,
): PageSlot[] {
  const totalPages = Math.max(1, Math.floor(total));
  const maxSlots = Math.max(5, Math.floor(slots));
  const page = Math.min(Math.max(1, Math.floor(current)), totalPages);

  // Everything fits — no ellipsis needed.
  if (totalPages <= maxSlots) {
    return range(1, totalPages);
  }

  // Reserve two slots for the first + last page and two for the ellipses;
  // what's left is the moving middle run.
  const middleCount = maxSlots - 4;
  const half = Math.floor(middleCount / 2);

  // Near the start: one run from page 1, ellipsis, last page.
  if (page <= 1 + half + 1) {
    return [...range(1, maxSlots - 2), "ellipsis", totalPages];
  }

  // Near the end: first page, ellipsis, one run to the last page.
  if (page >= totalPages - half - 1) {
    return [1, "ellipsis", ...range(totalPages - (maxSlots - 3), totalPages)];
  }

  // Middle: first, ellipsis, run around current, ellipsis, last.
  return [1, "ellipsis", ...range(page - half, page + half), "ellipsis", totalPages];
}

function range(start: number, end: number): number[] {
  const out: number[] = [];
  for (let i = start; i <= end; i++) out.push(i);
  return out;
}
