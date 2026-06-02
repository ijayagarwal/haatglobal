import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SellerRfqInvite — sent to each of the 10 trade-tier sellers picked
 * by the matcher (Plan P5.C028). Short by design: an RFQ is a
 * 48-hour window, the seller doesn't want a long email — they want
 * the specs + a click to quote.
 *
 * Buyer identity is masked until the seller's quote is accepted
 * (Plan P5.C019). We only surface: country, category, quantity,
 * destination, and the buyer's notes/specs (PII-checked at submit).
 */
export type SellerRfqInviteProps = {
  sellerFirstName?: string | null;
  categoryLabel: string;
  quantity: number;
  destinationCountry: string;
  buyerCountry: string;
  specsExcerpt: string;
  closesAtLabel: string;
  rfqUrl: string;
};

export function SellerRfqInvite({
  sellerFirstName,
  categoryLabel,
  quantity,
  destinationCountry,
  buyerCountry,
  specsExcerpt,
  closesAtLabel,
  rfqUrl,
}: SellerRfqInviteProps) {
  const greeting = sellerFirstName ? `, ${sellerFirstName}` : "";
  return (
    <EmailLayout
      preview={`New RFQ — ${categoryLabel} · ${quantity} units · closes ${closesAtLabel}`}
    >
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.MADDER,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Trade · RFQ invite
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
        A buyer's looking for {categoryLabel}
        {greeting}.
      </Heading>
      <Text
        style={{
          fontSize: "15px",
          lineHeight: "1.65",
          color: emailStyles.INK,
          margin: 0,
        }}
      >
        Our matcher picked you as one of ten trade-tier sellers who can fulfil this. Send a quote
        and you're in the running.
      </Text>

      <Text
        style={{
          fontSize: "13px",
          color: emailStyles.STONE,
          margin: "20px 0 6px",
          textTransform: "uppercase",
          letterSpacing: "1.5px",
        }}
      >
        The ask
      </Text>
      <Text
        style={{
          fontSize: "14px",
          lineHeight: "1.6",
          color: emailStyles.INK,
          margin: "0 0 4px",
        }}
      >
        <strong>Quantity:</strong> {quantity.toLocaleString("en-US")} units
      </Text>
      <Text
        style={{
          fontSize: "14px",
          lineHeight: "1.6",
          color: emailStyles.INK,
          margin: "0 0 4px",
        }}
      >
        <strong>Ships to:</strong> {destinationCountry}
      </Text>
      <Text
        style={{
          fontSize: "14px",
          lineHeight: "1.6",
          color: emailStyles.INK,
          margin: "0 0 4px",
        }}
      >
        <strong>Buyer based in:</strong> {buyerCountry}
      </Text>
      <Text
        style={{
          fontSize: "14px",
          lineHeight: "1.6",
          color: emailStyles.INK,
          margin: "0 0 12px",
        }}
      >
        <strong>Closes:</strong> {closesAtLabel}
      </Text>

      <Text
        style={{
          fontSize: "13px",
          color: emailStyles.STONE,
          margin: "16px 0 6px",
          textTransform: "uppercase",
          letterSpacing: "1.5px",
        }}
      >
        Specs (buyer's words)
      </Text>
      <Text
        style={{
          fontSize: "14px",
          lineHeight: "1.6",
          color: emailStyles.INK,
          margin: 0,
          fontStyle: "italic",
          borderLeft: `2px solid ${emailStyles.MIST}`,
          paddingLeft: "12px",
        }}
      >
        {specsExcerpt}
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
        View RFQ & quote
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        Buyer identity stays masked until you win the quote. The faster you respond, the better your
        win rate — most accepted quotes arrive within 24 hours.
      </Text>
    </EmailLayout>
  );
}

SellerRfqInvite.PreviewProps = {
  sellerFirstName: "Rajesh",
  categoryLabel: "handwoven cotton dish towels",
  quantity: 5000,
  destinationCountry: "United States",
  buyerCountry: "United States",
  specsExcerpt:
    "Looking for GSM 200-220, undyed/natural off-white, plain weave. Sample pack first, then bulk.",
  closesAtLabel: "Jun 4, 2026",
  rfqUrl: "https://www.ganges.world/seller/rfqs/abc-123",
} as SellerRfqInviteProps;

export default SellerRfqInvite;
