import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * PriceDropAlert — Plan P5.C067.
 *
 * Sent to wishlisters of a product when the seller updates the
 * basePriceInr downward. Idempotent via the sender's (template,
 * userId, productId, newPrice) key so the same drop doesn't fire
 * twice even if the cron retries.
 */
export type PriceDropAlertProps = {
  buyerFirstName?: string | null;
  productTitle: string;
  oldPriceFormatted: string;
  newPriceFormatted: string;
  sellerName: string;
  productUrl: string;
  emailPreferencesUrl: string;
};

export function PriceDropAlert({
  buyerFirstName,
  productTitle,
  oldPriceFormatted,
  newPriceFormatted,
  sellerName,
  productUrl,
  emailPreferencesUrl,
}: PriceDropAlertProps) {
  const greeting = buyerFirstName ? `, ${buyerFirstName}` : "";
  return (
    <EmailLayout preview={`${productTitle} dropped to ${newPriceFormatted}.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.SAGE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Wishlist · price drop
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
        Cheaper today{greeting}.
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "1.65", color: emailStyles.INK, margin: 0 }}>
        {sellerName} just lowered the price of {productTitle}.
      </Text>

      <Text
        style={{
          fontSize: "18px",
          margin: "16px 0 4px",
          color: emailStyles.STONE,
          textDecoration: "line-through",
        }}
      >
        {oldPriceFormatted}
      </Text>
      <Heading
        as="h2"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "32px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "0 0 16px",
        }}
      >
        {newPriceFormatted}
      </Heading>

      <Button
        href={productUrl}
        style={{
          backgroundColor: emailStyles.INK,
          color: emailStyles.PAPER,
          fontSize: "15px",
          fontWeight: 500,
          padding: "14px 28px",
          borderRadius: "3px",
          textDecoration: "none",
          display: "inline-block",
          margin: "8px 0",
        }}
      >
        Open the product
      </Button>

      <Text
        style={{
          fontSize: "12px",
          color: emailStyles.STONE,
          margin: "32px 0 0",
        }}
      >
        These price alerts cover products you wishlist.{" "}
        <a href={emailPreferencesUrl} style={{ color: emailStyles.STONE }}>
          Turn them off
        </a>{" "}
        from your email preferences.
      </Text>
    </EmailLayout>
  );
}

PriceDropAlert.PreviewProps = {
  buyerFirstName: "Ananya",
  productTitle: "Banarasi silk wrap",
  oldPriceFormatted: "₹4,800",
  newPriceFormatted: "₹3,900",
  sellerName: "Priya Sharma",
  productUrl: "https://www.ganges.world/products/banarasi-silk-wrap",
  emailPreferencesUrl: "https://www.ganges.world/account/email-preferences",
} as PriceDropAlertProps;

export default PriceDropAlert;
