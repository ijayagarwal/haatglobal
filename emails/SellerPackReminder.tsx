import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SellerPackReminder — nudge email, 48h after order placement if the
 * seller hasn't marked the shipment packed yet. Plan P4.C044.
 *
 * Tone matches haat's editorial restraint: not a panic, not a threat —
 * a steady reminder that a buyer in another time zone is waiting. The
 * 72-hour escalation is a separate flow (support hand-off) and isn't
 * an email.
 */
export type SellerPackReminderProps = {
  sellerFirstName?: string | null;
  orderNumber: string;
  hoursOpen: number;
  orderUrl: string;
};

export function SellerPackReminder({
  sellerFirstName,
  orderNumber,
  hoursOpen,
  orderUrl,
}: SellerPackReminderProps) {
  const greeting = sellerFirstName
    ? `A buyer's waiting, ${sellerFirstName}.`
    : "A buyer's waiting.";
  return (
    <EmailLayout preview={`Order ${orderNumber} is ${hoursOpen}h old and not yet packed.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Time to pack
      </Text>
      <Heading
        as="h1"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "26px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "0 0 12px",
          lineHeight: "1.2",
        }}
      >
        {greeting}
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "1.6", color: emailStyles.INK, margin: 0 }}>
        Order {orderNumber} has been sitting for {hoursOpen} hours. Book your courier, then enter
        the tracking ID on the order page — we'll email the buyer their tracking number.
      </Text>

      <Button
        href={orderUrl}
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
        Open the order
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        Need a hand with packaging or paperwork? Reply to this email and our support team will jump
        in.
      </Text>
    </EmailLayout>
  );
}

SellerPackReminder.PreviewProps = {
  sellerFirstName: "Priya",
  orderNumber: "HAT-2026-001247",
  hoursOpen: 48,
  orderUrl: "https://haatglobal.com/seller/orders/HAT-2026-001247",
} as SellerPackReminderProps;

export default SellerPackReminder;
