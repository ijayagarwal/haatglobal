import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SampleConversionNudge — Plan P5.C049.
 *
 * Fires 7d and 14d after a sample order is delivered. Tone shifts
 * a touch each milestone:
 *   • 7d  — soft prompt: "Hold it in your hands a few more days
 *          + come back when you're ready"
 *   • 14d — sharper nudge: "If the sample's worth scaling, the
 *           bulk RFQ pre-fills with this seller's details"
 *
 * One-click RFQ pre-fill via `rfqUrl` (carries query params the
 * /b2b/rfq/new page consumes).
 */
export type SampleConversionNudgeProps = {
  buyerFirstName?: string | null;
  sellerBusinessName: string;
  productTitle: string;
  milestone: "7d" | "14d";
  rfqUrl: string;
};

export function SampleConversionNudge({
  buyerFirstName,
  sellerBusinessName,
  productTitle,
  milestone,
  rfqUrl,
}: SampleConversionNudgeProps) {
  const greeting = buyerFirstName ? `, ${buyerFirstName}` : "";
  const isFinal = milestone === "14d";

  return (
    <EmailLayout
      preview={
        isFinal
          ? `Two weeks on — scaling ${productTitle}?`
          : `A week on — what did you think of ${productTitle}?`
      }
    >
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.SAGE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        haat trade · sample follow-up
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
        {isFinal ? `Worth scaling${greeting}?` : `How's the sample treating you${greeting}?`}
      </Heading>
      <Text
        style={{
          fontSize: "15px",
          lineHeight: "1.65",
          color: emailStyles.INK,
          margin: 0,
        }}
      >
        {isFinal
          ? `Two weeks since your ${productTitle} sample landed. If it's a fit, the bulk RFQ pre-fills with ${sellerBusinessName}'s details — one click and the cohort starts quoting.`
          : `It's been a week since ${sellerBusinessName} shipped you the ${productTitle} sample. When you're ready to talk numbers, our RFQ form pre-fills with their info — no copying needed.`}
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
        Open the pre-filled RFQ
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        Not the right fit? No follow-up after this — you'll only hear from us when there's news on
        an active RFQ.
      </Text>
    </EmailLayout>
  );
}

SampleConversionNudge.PreviewProps = {
  buyerFirstName: "David",
  sellerBusinessName: "Vrindavan Handlooms",
  productTitle: "handwoven cotton dish towel",
  milestone: "7d",
  rfqUrl: "https://www.ganges.world/b2b/rfq/new?seller=abc-123",
} as SampleConversionNudgeProps;

export default SampleConversionNudge;
