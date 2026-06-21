import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * BuyerQuoteResponse — the seller replied to a buyer's bulk quote request
 * (or declined). haat relays it; no contact details are shared. The buyer
 * reads the full reply on their quote-requests page.
 */
export type BuyerQuoteResponseProps = {
  buyerFirstName?: string | null;
  productTitle: string;
  declined: boolean;
  responseNote?: string | null;
  viewUrl: string;
};

export function BuyerQuoteResponse({
  buyerFirstName,
  productTitle,
  declined,
  responseNote,
  viewUrl,
}: BuyerQuoteResponseProps) {
  const greeting = buyerFirstName ? `You've heard back, ${buyerFirstName}.` : "You've heard back.";
  return (
    <EmailLayout
      preview={
        declined
          ? `Update on your quote request for ${productTitle}`
          : `Your bulk quote for ${productTitle} is in`
      }
    >
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        {declined ? "Quote request" : "Your quote"}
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
        {declined ? (
          <>
            The seller can't take a bulk order for <strong>{productTitle}</strong> right now. You
            can still buy it at the listed price, or browse similar makers.
          </>
        ) : (
          <>
            The seller sent a bulk quote for <strong>{productTitle}</strong>. Open your quote
            requests to see the unit price, lead time, and their note.
          </>
        )}
      </Text>

      {responseNote && (
        <Text
          style={{
            fontSize: "14px",
            lineHeight: "1.6",
            color: emailStyles.INK,
            margin: "16px 0 0",
            padding: "12px 16px",
            backgroundColor: emailStyles.PAPER,
            borderRadius: "4px",
          }}
        >
          "{responseNote}"
        </Text>
      )}

      <Button
        href={viewUrl}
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
        View your quote requests
      </Button>
    </EmailLayout>
  );
}

BuyerQuoteResponse.PreviewProps = {
  buyerFirstName: "David",
  productTitle: "Banarasi silk dupatta",
  declined: false,
  responseNote: "Happy to do 200 at ₹1,450/unit, 3-week lead time.",
  viewUrl: "https://haatglobal.com/account/quote-requests",
} as BuyerQuoteResponseProps;

export default BuyerQuoteResponse;
