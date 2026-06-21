import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SellerQuoteRequest — a buyer asked for a bulk price on a listing the
 * seller opted into RFQ for. Routed instantly so the seller can reply
 * through the dashboard (haat relays the reply to the buyer — no contact
 * details are exchanged either way).
 */
export type SellerQuoteRequestProps = {
  sellerFirstName?: string | null;
  productTitle: string;
  quantity: number;
  rfqUrl: string;
};

export function SellerQuoteRequest({
  sellerFirstName,
  productTitle,
  quantity,
  rfqUrl,
}: SellerQuoteRequestProps) {
  const greeting = sellerFirstName ? `A bulk enquiry, ${sellerFirstName}.` : "A bulk enquiry.";
  return (
    <EmailLayout preview={`Bulk quote request — ${quantity} × ${productTitle}`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Quote request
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
        A buyer wants <strong>{quantity.toLocaleString("en-US")}</strong> of{" "}
        <strong>{productTitle}</strong> and asked for a bulk price. Reply with a unit price and lead
        time from your dashboard — we relay it to them. You set the terms; there's no obligation.
      </Text>

      <Button
        href={rfqUrl}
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
        Respond to the request
      </Button>
    </EmailLayout>
  );
}

SellerQuoteRequest.PreviewProps = {
  sellerFirstName: "Priya",
  productTitle: "Banarasi silk dupatta",
  quantity: 200,
  rfqUrl: "https://haatglobal.com/seller/rfqs",
} as SellerQuoteRequestProps;

export default SellerQuoteRequest;
