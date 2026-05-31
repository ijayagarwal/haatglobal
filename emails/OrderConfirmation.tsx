import { Button, Heading, Hr, Section, Text } from "@react-email/components";
import { siteInfo } from "@/lib/site-info";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * OrderConfirmation — sent immediately after createOrder completes.
 *
 * Brand-voice "thank you" + the order number on its own line + a per-line
 * summary (title + qty × unit) + the totals block + a "Track your order"
 * ink button → /orders/[orderNumber]. The tracking page is open by order
 * number so the button works for guest checkouts.
 *
 * Keeps it short. Big over-formatted emails read like marketing; the
 * confirmation should read like a quiet receipt.
 */
export type OrderConfirmationLine = {
  titleSnapshot: string;
  qty: number;
  unitFormatted: string; // e.g. "$84.00"
  lineFormatted: string; // e.g. "$168.00"
  variantLabelSnapshot?: string | null;
};

export type OrderConfirmationProps = {
  buyerFirstName?: string | null;
  orderNumber: string;
  lines: OrderConfirmationLine[];
  subtotalFormatted: string;
  shippingFormatted: string;
  dutyFormatted?: string | null;
  taxFormatted?: string | null;
  totalFormatted: string;
  trackingUrl: string;
  shipToCity: string;
  shipToCountry: string;
  sellerCount: number;
};

export function OrderConfirmation({
  buyerFirstName,
  orderNumber,
  lines,
  subtotalFormatted,
  shippingFormatted,
  dutyFormatted,
  taxFormatted,
  totalFormatted,
  trackingUrl,
  shipToCity,
  shipToCountry,
  sellerCount,
}: OrderConfirmationProps) {
  const greeting = buyerFirstName ? `Thank you, ${buyerFirstName}.` : "Thank you for your order.";
  const shipNote =
    sellerCount === 1
      ? "One seller is packing and shipping your piece."
      : `${sellerCount} sellers will pack and ship their pieces separately.`;

  return (
    <EmailLayout preview={`Order ${orderNumber} — confirmed.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Order confirmed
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
        {shipNote} Track each shipment below.
      </Text>
      <Text
        style={{
          fontFamily: "Courier, monospace",
          fontSize: "13px",
          color: emailStyles.STONE,
          margin: "12px 0 0",
        }}
      >
        Order {orderNumber}
      </Text>

      <Hr style={{ borderColor: emailStyles.MIST, margin: "24px 0" }} />

      <Section>
        {lines.map((line, i) => (
          <Text
            // biome-ignore lint/suspicious/noArrayIndexKey: emails render once + statically; no list mutation
            key={`${line.titleSnapshot}-${i}`}
            style={{
              fontSize: "14px",
              lineHeight: "1.55",
              color: emailStyles.INK,
              margin: i === 0 ? "0 0 8px" : "0 0 8px",
            }}
          >
            <strong style={{ fontFamily: "Georgia, serif", fontWeight: 400 }}>
              {line.titleSnapshot}
            </strong>
            {line.variantLabelSnapshot ? (
              <span style={{ color: emailStyles.STONE }}> · {line.variantLabelSnapshot}</span>
            ) : null}
            <br />
            <span style={{ color: emailStyles.STONE, fontSize: "13px" }}>
              {line.qty} × {line.unitFormatted}
            </span>
            <span style={{ float: "right", fontFamily: "Georgia, serif" }}>
              {line.lineFormatted}
            </span>
          </Text>
        ))}
      </Section>

      <Hr style={{ borderColor: emailStyles.MIST, margin: "24px 0" }} />

      <SummaryRow label="Items" value={subtotalFormatted} />
      <SummaryRow label="Shipping" value={shippingFormatted} />
      {dutyFormatted && <SummaryRow label="Import duty" value={dutyFormatted} />}
      {taxFormatted && <SummaryRow label="Destination tax" value={taxFormatted} />}
      <SummaryRow label="Total paid" value={totalFormatted} emphasis />

      <Text
        style={{
          fontSize: "13px",
          color: emailStyles.STONE,
          margin: "12px 0 0",
        }}
      >
        Held in escrow until you confirm delivery.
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
        Track your order
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "16px 0 0" }}>
        Shipping to {shipToCity}, {shipToCountry}. Questions? Reply to this email — we read every
        one.
      </Text>
    </EmailLayout>
  );
}

function SummaryRow({
  label,
  value,
  emphasis,
}: {
  label: string;
  value: string;
  emphasis?: boolean;
}) {
  return (
    <Text
      style={{
        fontSize: emphasis ? "15px" : "14px",
        lineHeight: "1.6",
        color: emailStyles.INK,
        margin: "0 0 4px",
        fontFamily: emphasis ? "Georgia, serif" : "Helvetica, Arial, sans-serif",
      }}
    >
      <span style={{ color: emailStyles.STONE }}>{label}</span>
      <span style={{ float: "right" }}>{value}</span>
    </Text>
  );
}

OrderConfirmation.PreviewProps = {
  buyerFirstName: "Ananya",
  orderNumber: "HAT-2026-001247",
  lines: [
    {
      titleSnapshot: "Handwoven Banarasi silk shawl, madder-red ground",
      qty: 1,
      unitFormatted: "$288.00",
      lineFormatted: "$288.00",
    },
  ],
  subtotalFormatted: "$288.00",
  shippingFormatted: "$12.00",
  totalFormatted: "$300.00",
  trackingUrl: `${siteInfo.url}/orders/HAT-2026-001247`,
  shipToCity: "Brooklyn",
  shipToCountry: "US",
  sellerCount: 1,
} as OrderConfirmationProps;

export default OrderConfirmation;
