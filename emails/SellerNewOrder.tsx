import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SellerNewOrder — instant "you've got an order" email to the seller the
 * moment a buyer checks out. The bell notification covers in-app; this is
 * the email so a seller who isn't looking at the dashboard still hears
 * within seconds (not next nightly digest).
 *
 * Editorial, not shouty: a buyer chose your work — here's what to do next.
 */
export type SellerNewOrderProps = {
  sellerFirstName?: string | null;
  orderNumber: string;
  itemCount: number;
  orderUrl: string;
};

export function SellerNewOrder({
  sellerFirstName,
  orderNumber,
  itemCount,
  orderUrl,
}: SellerNewOrderProps) {
  const greeting = sellerFirstName
    ? `You've got an order, ${sellerFirstName}.`
    : "You've got an order.";
  const itemText = itemCount === 1 ? "1 piece" : `${itemCount} pieces`;
  return (
    <EmailLayout preview={`New order ${orderNumber} — ${itemText} to pack.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        New order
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
        A buyer just ordered {itemText} from your shop — order {orderNumber}. Pack it within 48
        hours to keep your on-time rate strong. Book your courier, then enter the tracking ID on the
        order page — we'll generate the customs paperwork and email the buyer their tracking.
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
        View the order
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        Payment is held safely in escrow and released to you after the buyer's delivery window.
      </Text>
    </EmailLayout>
  );
}

SellerNewOrder.PreviewProps = {
  sellerFirstName: "Priya",
  orderNumber: "HAT-2026-001247",
  itemCount: 2,
  orderUrl: "https://haatglobal.com/seller/orders/HAT-2026-001247",
} as SellerNewOrderProps;

export default SellerNewOrder;
