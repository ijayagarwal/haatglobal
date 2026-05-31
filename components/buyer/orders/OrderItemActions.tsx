import Link from "next/link";
import { siteInfo } from "@/lib/site-info";

/**
 * Per-item action row on the order tracking page (Spec §B-05).
 *
 *   • Issue with item — mailto: handoff at MVP. The full
 *     refund_request flow (auto-routed Keep-It-Refund / partial / full
 *     return) lands in P4.C056-060; the mailto keeps the surface
 *     honest until then so the buyer is never stuck.
 *   • Buy again — straight link to the product page; cart-add UI lives
 *     there.
 *   • Leave review — gated behind delivered. Pre-delivery it renders
 *     disabled with a tooltip ("Leave a review once it arrives.").
 *     The /review flow itself is P5.C001-005.
 */
export function OrderItemActions({
  productSlug,
  productTitle,
  orderNumber,
  isDelivered,
}: {
  productSlug: string;
  productTitle: string;
  orderNumber: string;
  isDelivered: boolean;
}) {
  const subject = encodeURIComponent(`Issue with order ${orderNumber} — ${productTitle}`);
  const issueHref = `mailto:${siteInfo.email}?subject=${subject}`;
  const buyAgainHref = `/products/${productSlug}`;
  const reviewHref = `/orders/${orderNumber}/review?item=${encodeURIComponent(productSlug)}`;

  return (
    <ul className="text-caption text-stone mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <li>
        <a href={issueHref} className="hover:text-ink underline-offset-4 hover:underline">
          Issue with item
        </a>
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
