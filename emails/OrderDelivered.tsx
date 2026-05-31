import { Button, Heading, Hr, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * OrderDelivered — sent when a single shipment transitions to delivered.
 *
 * One email per shipment (mirrors OrderShipped). Two emotional jobs:
 *   1. Close the loop ("It's with you.") + prompt the review.
 *   2. Surface the Keep-It-Refund policy when bundle value < $50 — small
 *      pieces ship back at a loss for everyone, so haat just refunds and
 *      lets the buyer keep the piece (Build Spec §8.3). Calling out the
 *      policy in the delivered email is the right teach moment.
 *
 * Fires from the carrier-webhook → shipment.deliveredAt path in P4.C046.
 */
export type OrderDeliveredProps = {
  buyerFirstName?: string | null;
  orderNumber: string;
  sellerFirstName: string;
  reviewUrl: string;
  trackingUrl: string;
  /** Bundle value in USD-equivalent, used only for the de-minimis hint. */
  bundleUsdEquivalent: number | null;
};

const KEEP_IT_REFUND_THRESHOLD_USD = 50;

export function OrderDelivered({
  buyerFirstName,
  orderNumber,
  sellerFirstName,
  reviewUrl,
  trackingUrl,
  bundleUsdEquivalent,
}: OrderDeliveredProps) {
  const greeting = buyerFirstName ? `It's with you, ${buyerFirstName}.` : "Your piece has landed.";
  const eligibleForKeepIt =
    bundleUsdEquivalent !== null && bundleUsdEquivalent < KEEP_IT_REFUND_THRESHOLD_USD;

  return (
    <EmailLayout preview="Delivered — leave a note when you have a moment.">
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Delivered
      </Text>
      <Heading
        as="h1"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "28px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "0 0 12px",
          lineHeight: "1.15",
        }}
      >
        {greeting}
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "1.6", color: emailStyles.INK, margin: 0 }}>
        {sellerFirstName} has been notified that the bundle landed. Take a moment with it — then, if
        you can spare two minutes, leave a note for them.
      </Text>

      <Button
        href={reviewUrl}
        style={{
          backgroundColor: emailStyles.INK,
          color: emailStyles.PAPER,
          fontSize: "15px",
          fontWeight: 500,
          padding: "14px 28px",
          borderRadius: "3px",
          textDecoration: "none",
          display: "inline-block",
          margin: "20px 0 8px",
        }}
      >
        Leave a review
      </Button>

      <Text
        style={{
          fontFamily: "Courier, monospace",
          fontSize: "13px",
          color: emailStyles.STONE,
          margin: "16px 0 0",
        }}
      >
        Order {orderNumber}
      </Text>

      <Hr style={{ borderColor: emailStyles.MIST, margin: "28px 0" }} />

      <Text
        style={{
          fontSize: "13px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "0 0 8px",
          textTransform: "uppercase",
        }}
      >
        If something's wrong
      </Text>

      {eligibleForKeepIt ? (
        <Text style={{ fontSize: "14px", lineHeight: "1.6", color: emailStyles.INK, margin: 0 }}>
          For pieces under ${KEEP_IT_REFUND_THRESHOLD_USD}, haat issues a full refund and you keep
          the item — return shipping costs more than the piece for both of us. Reply to this email
          within 30 days with a photo and a sentence, and we'll process it within 3 business days.
        </Text>
      ) : (
        <Text style={{ fontSize: "14px", lineHeight: "1.6", color: emailStyles.INK, margin: 0 }}>
          Reply to this email within 30 days. We'll route through {sellerFirstName} if a return is
          the right call, or refund directly if the piece is damaged in transit. Either way, your
          money is in escrow until you confirm.
        </Text>
      )}

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        Order page:{" "}
        <a href={trackingUrl} style={{ color: emailStyles.MADDER }}>
          {trackingUrl}
        </a>
      </Text>
    </EmailLayout>
  );
}

OrderDelivered.PreviewProps = {
  buyerFirstName: "Ananya",
  orderNumber: "HAT-2026-001247",
  sellerFirstName: "Priya",
  reviewUrl: "https://www.ganges.world/orders/HAT-2026-001247/review",
  trackingUrl: "https://www.ganges.world/orders/HAT-2026-001247",
  bundleUsdEquivalent: 42,
} as OrderDeliveredProps;

export default OrderDelivered;
