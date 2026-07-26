import { CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { type PageSlot, paginationWindow } from "@/lib/buyer/pagination";

/**
 * <Pagination /> — numbered paging for the buyer grids.
 *
 * Replaces the one-way "Load more" link, which could only ever go forward:
 * there was no way back to page 1 short of editing the URL or hitting the
 * back button N times, and no sense of how much catalogue was left.
 *
 * Server component — every page is a plain <Link>, so the state stays in the
 * URL (shareable, back-button-safe, crawlable) with no client JS. rel=prev/next
 * gives crawlers the sequence.
 */
export function Pagination({
  currentPage,
  totalPages,
  hrefForPage,
  totalItems,
}: {
  currentPage: number;
  totalPages: number;
  /** Build the URL for a page number — each surface keeps its own query shape. */
  hrefForPage: (page: number) => string;
  /** Rendered as the "N pieces" count beside the control. */
  totalItems?: number;
}) {
  if (totalPages <= 1) return null;

  const page = Math.min(Math.max(1, currentPage), totalPages);
  const slots = paginationWindow(page, totalPages);
  const prev = page > 1 ? page - 1 : null;
  const next = page < totalPages ? page + 1 : null;

  return (
    <nav
      aria-label="Pagination"
      className="border-mist mt-12 flex flex-col items-center gap-4 border-t pt-8"
    >
      <ul className="flex flex-wrap items-center justify-center gap-1.5">
        <li>
          {prev ? (
            <Link
              href={hrefForPage(prev)}
              rel="prev"
              aria-label="Previous page"
              className="border-mist text-ink hover:border-ink inline-flex min-h-11 items-center gap-1 rounded-xs border px-3 py-2 text-body-sm transition-colors"
            >
              <CaretLeft size={14} weight="bold" aria-hidden />
              <span className="hidden sm:inline">Previous</span>
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className="border-mist text-stone/40 inline-flex min-h-11 cursor-not-allowed items-center gap-1 rounded-xs border px-3 py-2 text-body-sm"
            >
              <CaretLeft size={14} weight="bold" aria-hidden />
              <span className="hidden sm:inline">Previous</span>
            </span>
          )}
        </li>

        {slots.map((slot, i) => (
          <li key={slotKey(slot, i)}>
            {slot === "ellipsis" ? (
              <span className="text-stone inline-flex min-h-11 items-center px-2 text-body-sm">
                …
              </span>
            ) : slot === page ? (
              <span
                aria-current="page"
                className="bg-ink text-paper inline-flex min-h-11 min-w-11 items-center justify-center rounded-xs px-3 py-2 text-body-sm font-medium tabular-nums"
              >
                {slot}
              </span>
            ) : (
              <Link
                href={hrefForPage(slot)}
                aria-label={`Page ${slot}`}
                className="border-mist text-ink hover:border-ink inline-flex min-h-11 min-w-11 items-center justify-center rounded-xs border px-3 py-2 text-body-sm tabular-nums transition-colors"
              >
                {slot}
              </Link>
            )}
          </li>
        ))}

        <li>
          {next ? (
            <Link
              href={hrefForPage(next)}
              rel="next"
              aria-label="Next page"
              className="border-mist text-ink hover:border-ink inline-flex min-h-11 items-center gap-1 rounded-xs border px-3 py-2 text-body-sm transition-colors"
            >
              <span className="hidden sm:inline">Next</span>
              <CaretRight size={14} weight="bold" aria-hidden />
            </Link>
          ) : (
            <span
              aria-disabled="true"
              className="border-mist text-stone/40 inline-flex min-h-11 cursor-not-allowed items-center gap-1 rounded-xs border px-3 py-2 text-body-sm"
            >
              <span className="hidden sm:inline">Next</span>
              <CaretRight size={14} weight="bold" aria-hidden />
            </span>
          )}
        </li>
      </ul>

      <p className="text-caption text-stone">
        Page {page} of {totalPages}
        {typeof totalItems === "number" && ` · ${totalItems.toLocaleString("en-US")} pieces`}
      </p>
    </nav>
  );
}

function slotKey(slot: PageSlot, index: number): string {
  return slot === "ellipsis" ? `gap-${index}` : `page-${slot}`;
}
