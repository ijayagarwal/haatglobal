import { Button, Heading, Section, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * Sent once when the seller reaches /seller/signup/complete with the bank
 * step verified. Tier-aware: explains where the seller is now and the
 * single next thing that lifts them to haat verified.
 *
 * Subject line lives in lib/email/senders.ts. Idempotency key keys on
 * sellerId so a refresh on the completion page does not re-send.
 */
export type SellerSignupCompleteProps = {
  name?: string;
  tierLabel: string;
  nextHint?: string | null;
  dashboardUrl?: string;
  firstListingUrl?: string;
};

export function SellerSignupComplete({
  name,
  tierLabel,
  nextHint,
  dashboardUrl = "https://www.ganges.world/seller",
  firstListingUrl = "https://www.ganges.world/seller/listings/new",
}: SellerSignupCompleteProps) {
  const greeting = name ? `You're set, ${name}.` : "You're set.";
  return (
    <EmailLayout preview={`Your shop is live on haat — current tier: ${tierLabel}.`}>
      <Heading
        as="h1"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "26px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "16px 0 8px",
        }}
      >
        {greeting}
      </Heading>
      <Text style={{ fontSize: "16px", lineHeight: "1.65", color: emailStyles.INK }}>
        Your shop is live. Buyers from 75+ countries can find it once you publish your first
        product. Today your current tier is{" "}
        <strong style={{ color: emailStyles.INK }}>{tierLabel}</strong>.
      </Text>

      {nextHint ? (
        <Section
          style={{
            backgroundColor: emailStyles.BONE,
            borderRadius: "6px",
            padding: "16px 20px",
            margin: "16px 0",
          }}
        >
          <Text
            style={{ fontSize: "13px", color: emailStyles.STONE, margin: 0, letterSpacing: "1px" }}
          >
            WHAT UNLOCKS NEXT
          </Text>
          <Text
            style={{
              fontSize: "15px",
              color: emailStyles.INK,
              margin: "6px 0 0",
              lineHeight: 1.65,
            }}
          >
            {nextHint}
          </Text>
        </Section>
      ) : null}

      <Text style={{ fontSize: "16px", lineHeight: "1.65", color: emailStyles.INK }}>
        Publish your first listing — our AI writes the description, suggests an HS code, and
        recommends a price band from a photo and a few words.
      </Text>

      <Button
        href={firstListingUrl}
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
        Add your first product
      </Button>

      <Text style={{ fontSize: "14px", color: emailStyles.STONE, margin: "16px 0 0" }}>
        Or head to{" "}
        <a href={dashboardUrl} style={{ color: emailStyles.MADDER, textDecoration: "none" }}>
          your dashboard
        </a>{" "}
        — orders, payouts, story, settings.
      </Text>
    </EmailLayout>
  );
}

export default SellerSignupComplete;
