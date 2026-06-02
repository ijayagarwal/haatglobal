import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * BackInStockAlert — Plan P5.C068.
 *
 * Sent when a sold-out variant the buyer subscribed to comes
 * back into stock. The variant + product context makes it
 * obvious which size/colour returned. notifiedAt on the
 * back_in_stock_subscriptions row guards against re-fires.
 */
export type BackInStockAlertProps = {
  buyerFirstName?: string | null;
  productTitle: string;
  variantLabel: string;
  sellerName: string;
  productUrl: string;
  emailPreferencesUrl: string;
};

export function BackInStockAlert({
  buyerFirstName,
  productTitle,
  variantLabel,
  sellerName,
  productUrl,
  emailPreferencesUrl,
}: BackInStockAlertProps) {
  const greeting = buyerFirstName ? `, ${buyerFirstName}` : "";
  return (
    <EmailLayout preview={`${productTitle} (${variantLabel}) is back.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.SAGE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Back in stock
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
        It's back{greeting}.
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "1.65", color: emailStyles.INK, margin: 0 }}>
        {sellerName} just restocked {productTitle} ({variantLabel}). Hand-made runs are small — the
        next stockout could be soon.
      </Text>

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
          margin: "24px 0 8px",
        }}
      >
        Bring it home
      </Button>

      <Text
        style={{
          fontSize: "12px",
          color: emailStyles.STONE,
          margin: "32px 0 0",
        }}
      >
        You asked us to notify you when this variant came back.{" "}
        <a href={emailPreferencesUrl} style={{ color: emailStyles.STONE }}>
          Adjust which alerts you receive
        </a>
        .
      </Text>
    </EmailLayout>
  );
}

BackInStockAlert.PreviewProps = {
  buyerFirstName: "Ananya",
  productTitle: "Banarasi silk wrap",
  variantLabel: "Indigo · L",
  sellerName: "Priya Sharma",
  productUrl: "https://www.ganges.world/products/banarasi-silk-wrap",
  emailPreferencesUrl: "https://www.ganges.world/account/email-preferences",
} as BackInStockAlertProps;

export default BackInStockAlert;
