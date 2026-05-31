import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * OrderShipped — sent when a single shipment transitions to shipped.
 *
 * Multi-seller orders fire this once per shipment (not once per order)
 * because each bundle ships separately on its own ETA. The buyer's
 * mailbox sees one email per "this is now on its way."
 *
 * Fires from the seller mark-packed flow when it lands at P4.C043. The
 * template + send hook ship now so the wiring is one-line at that point.
 */
export type OrderShippedProps = {
  buyerFirstName?: string | null;
  orderNumber: string;
  sellerName: string;
  carrier: string; // "DHL Express", "Xindus", "mock" — surfaced as-is for now
  trackingNumber: string | null;
  etaWindowText: string | null; // e.g. "5–9 business days"
  trackingUrl: string;
};

export function OrderShipped({
  buyerFirstName,
  orderNumber,
  sellerName,
  carrier,
  trackingNumber,
  etaWindowText,
  trackingUrl,
}: OrderShippedProps) {
  const greeting = buyerFirstName ? `On its way, ${buyerFirstName}.` : "Your piece is on its way.";
  return (
    <EmailLayout preview={`Your ${sellerName} piece is on its way.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Shipped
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
        {sellerName} has handed your bundle to {carrier}.
        {etaWindowText ? ` Expect it in ${etaWindowText}.` : ""}
      </Text>

      {trackingNumber && (
        <Text
          style={{
            fontFamily: "Courier, monospace",
            fontSize: "14px",
            color: emailStyles.INK,
            background: emailStyles.BONE,
            border: `1px solid ${emailStyles.MIST}`,
            borderRadius: "3px",
            padding: "10px 14px",
            margin: "20px 0 8px",
          }}
        >
          Tracking: {trackingNumber}
        </Text>
      )}

      <Text
        style={{
          fontFamily: "Courier, monospace",
          fontSize: "13px",
          color: emailStyles.STONE,
          margin: trackingNumber ? "4px 0 0" : "20px 0 0",
        }}
      >
        Order {orderNumber}
      </Text>

      <Button
        href={trackingUrl}
        style={{
          backgroundColor: emailStyles.INK,
          color: emailStyles.PAPER,
          fontSize: "15px",
          fontWeight: 500,
          padding: "14px 28px",
          borderRadius: "3px",
          textDecoration: "none",
          display: "inline-block",
          margin: "24px 0 8px",
        }}
      >
        Follow the journey
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "16px 0 0" }}>
        Hold steady — handwoven pieces don't always race through customs. We'll email again the
        moment it lands.
      </Text>
    </EmailLayout>
  );
}

OrderShipped.PreviewProps = {
  buyerFirstName: "Ananya",
  orderNumber: "HAT-2026-001247",
  sellerName: "Priya Sharma",
  carrier: "DHL Express",
  trackingNumber: "1Z 999 AA1 0123 4567 84",
  etaWindowText: "5–9 business days",
  trackingUrl: "https://www.ganges.world/orders/HAT-2026-001247",
} as OrderShippedProps;

export default OrderShipped;
