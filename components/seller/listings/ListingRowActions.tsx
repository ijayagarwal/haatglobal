"use client";

/**
 * Per-row action group — Edit / View / Archive / Unarchive / Duplicate.
 *
 * Renders as a row of inline links + form-buttons (no dropdown menu —
 * Radix dropdown would add a dep for one screen; an inline group reads
 * cleanly enough at MVP scale and supports keyboard navigation natively).
 *
 * The destructive actions (archive, unarchive, duplicate) go through
 * Server Actions wrapped in <form>s so the browser handles confirmation
 * naturally — no client-side state.
 */

import Link from "next/link";
import {
  archiveProduct,
  deleteProduct,
  duplicateProduct,
  unarchiveProduct,
} from "@/lib/seller/listings-actions";

export type ListingRowStatus = "draft" | "review" | "published" | "archived";

export function ListingRowActions({
  productId,
  status,
  slug,
}: {
  productId: string;
  status: ListingRowStatus;
  slug: string | null;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1.5">
      {/* ?flow=manual keeps the editor open even for blank drafts (the
          quick flow would otherwise bounce Untitled drafts to the AI
          generation step). */}
      {(status === "draft" || status === "review") && (
        <Link
          href={`/seller/listings/new/quick/${productId}/review?flow=manual`}
          className="text-ink text-body-sm underline-offset-4 hover:underline"
        >
          Continue
        </Link>
      )}
      {status === "published" && (
        <>
          <Link
            href={`/seller/listings/new/quick/${productId}/review?flow=manual`}
            className="text-ink text-body-sm underline-offset-4 hover:underline"
          >
            Edit
          </Link>
          {slug && (
            <Link
              href={`/products/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="text-ink text-body-sm underline-offset-4 hover:underline"
            >
              View as buyer
            </Link>
          )}
        </>
      )}

      <form action={duplicateProduct}>
        <input type="hidden" name="productId" value={productId} />
        <button
          type="submit"
          className="text-stone hover:text-ink text-body-sm underline-offset-4 hover:underline"
        >
          Duplicate
        </button>
      </form>

      {status === "archived" ? (
        <form action={unarchiveProduct}>
          <input type="hidden" name="productId" value={productId} />
          <button
            type="submit"
            className="text-stone hover:text-ink text-body-sm underline-offset-4 hover:underline"
          >
            Unarchive
          </button>
        </form>
      ) : (
        <form action={archiveProduct}>
          <input type="hidden" name="productId" value={productId} />
          <button
            type="submit"
            className="text-stone hover:text-brick text-body-sm underline-offset-4 hover:underline"
          >
            Archive
          </button>
        </form>
      )}

      {/* Permanent delete — native confirm() guards the destructive step;
          past orders survive (order lines snapshot title + price, and the
          FK is ON DELETE SET NULL). */}
      <form
        action={deleteProduct}
        onSubmit={(e) => {
          if (
            !window.confirm(
              "Delete this listing permanently? Photos and variants are removed too. Past orders are not affected. This cannot be undone.",
            )
          ) {
            e.preventDefault();
          }
        }}
      >
        <input type="hidden" name="productId" value={productId} />
        <button
          type="submit"
          className="text-brick/80 hover:text-brick text-body-sm underline-offset-4 hover:underline"
        >
          Delete
        </button>
      </form>
    </div>
  );
}
