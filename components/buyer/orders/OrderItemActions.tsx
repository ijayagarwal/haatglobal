import Link from "next/link";

/**
 * Per-item action row on the order tracking page (Spec §B-05).
 *
 *   • Issue with item — Smart Returns flow (P4.C056-060). Routes to
 *     /orders/[orderNumber]/issue/[itemId] where the auto-router
 *     (Keep-It-Refund / partial / full return) lands the request.
 *   • Buy again — straight link to the product page; cart-add UI lives
 *     there.
 *   • Leave review — gated behind delivered. Pre-delivery it renders
 *     disabled with a tooltip ("Leave a review once it arrives.").
 *     The /review flow itself is P5.C001-005.
 */
export function OrderItemActions({
  orderItemId,
  productSlug,
  orderNumber,
  keyQuery = "",
  isDelivered,
}: {
  orderItemId: string;
  productSlug: string;
  productTitle: string;
  orderNumber: string;
  /** "?k=…" when the viewer opened the order by its access key (guests). */
  keyQuery?: string;
  isDelivered: boolean;
}) {
  const issueHref = `/orders/${orderNumber}/issue/${orderItemId}${keyQuery}`;
  const buyAgainHref = `/products/${productSlug}`;
  const reviewHref = `/orders/${orderNumber}/review?item=${encodeURIComponent(productSlug)}`;

  return (
    <ul className="text-caption text-stone mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <li>
        <Link href={issueHref} className="hover:text-ink underline-offset-4 hover:underline">
          Issue with item
        </Link>
      </li>
      <Dot />
      <li>
        <Link href={buyAgainHref} className="hover:text-ink underline-offset-4 hover:underline">
          Buy again
        </Link>
      </li>
      <Dot />
      <li>
        {isDelivered ? (
          <Link href={reviewHref} className="hover:text-ink underline-offset-4 hover:underline">
            Leave a review
          </Link>
        ) : (
          <span
            className="text-stone/60 cursor-not-allowed"
            title="Leave a review once it arrives."
          >
            Leave a review · soon
          </span>
        )}
      </li>
    </ul>
  );
}

function Dot() {
  return (
    <li className="text-stone/40" aria-hidden>
      ·
    </li>
  );
}
