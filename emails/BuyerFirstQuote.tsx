import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * BuyerFirstQuote — sent to the buyer when the first of the 10
 * invited sellers submits a quote (Plan P5.C029).
 *
 * Tone: a quiet confirmation that the process is working. The
 * buyer doesn't want a marketing email — they want to know "quotes
 * have started arriving, here's where to see them."
 *
 * Idempotency at the sender layer keys on rfqId so only the FIRST
 * quote triggers this; subsequent quotes appear silently on the
 * dashboard. The seller-side competitiveness percentile (lib/rfq
 * future stretch) discourages low-balling the first quote.
 */
export type BuyerFirstQuoteProps = {
  buyerFirstName?: string | null;
  categoryLabel: string;
  rfqUrl: string;
};

export function BuyerFirstQuote({ buyerFirstName, categoryLabel, rfqUrl }: BuyerFirstQuoteProps) {
  const greeting = buyerFirstName ? `, ${buyerFirstName}` : "";
  return (
    <EmailLayout preview={`Your first quote on the ${categoryLabel} RFQ is in.`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.SAGE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Quote received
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
        Quotes are arriving{greeting}.
      </Heading>
      <Text
        style={{
          fontSize: "15px",
          lineHeight: "1.65",
          color: emailStyles.INK,
          margin: 0,
        }}
      >
        A trade-tier seller just sent a quote for your {categoryLabel} RFQ. Most of the others
        usually follow within 24 hours — give it a day, then compare side-by-side.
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
        See the quote
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        We'll let you know once the 48-hour window closes. You can accept any quote at any time
        before then.
      </Text>
    </EmailLayout>
  );
}

BuyerFirstQuote.PreviewProps = {
  buyerFirstName: "David",
  categoryLabel: "handwoven cotton dish towels",
  rfqUrl: "https://www.ganges.world/b2b/rfq/abc-123/quotes",
} as BuyerFirstQuoteProps;

export default BuyerFirstQuote;
