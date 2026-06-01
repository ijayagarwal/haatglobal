import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SellerTierChange — promotion / warning / demotion email — Plan P5.C012-013.
 *
 * Three flavours sharing one template + one tone:
 *   • promoted — the win moment. Lead with congratulations + the
 *                concrete benefit (faster payouts + the badge).
 *   • warned   — the soft alarm. 7-day window before the demote
 *                cron acts. The buyer's perspective: "you can fix
 *                this before it changes." Includes the specific
 *                blocker.
 *   • demoted  — the actual demotion notification (sent by the
 *                cron after the 7-day window). Brief, no shame,
 *                points at the path back up.
 */
export type SellerTierEmailProps = {
  sellerFirstName?: string | null;
  kind: "promoted" | "warned" | "demoted";
  targetTier: "new" | "verified" | "trade";
  dashboardUrl: string;
  /** Brief reason the seller can act on ("Average rating dropped to 3.8."). */
  reason?: string | null;
};

const TIER_LABEL: Record<SellerTierEmailProps["targetTier"], string> = {
  new: "New",
  verified: "haat verified",
  trade: "Trade",
};

export function SellerTierChange({
  sellerFirstName,
  kind,
  targetTier,
  dashboardUrl,
  reason,
}: SellerTierEmailProps) {
  const greeting = sellerFirstName ? `, ${sellerFirstName}` : "";
  const tierName = TIER_LABEL[targetTier];

  const config = (() => {
    if (kind === "promoted") {
      return {
        kicker: "Promotion",
        kickerColor: emailStyles.SAGE,
        headline: `You're ${tierName} now${greeting}.`,
        body:
          tierName === "Trade"
            ? "You've earned the indigo Trade badge. RFQ matching opens for you in the next batch, and your payout cycle moves to T+3 days."
            : "You've earned the sage haat-verified badge. Your payout cycle moves to T+7 days, and the trust signal shows on every product page.",
        ctaLabel: "See it on your dashboard",
        preview: `Welcome to ${tierName} on haat.`,
      };
    }
    if (kind === "warned") {
      return {
        kicker: "Heads up",
        kickerColor: emailStyles.AMBER,
        headline: `A quick note on your tier${greeting}.`,
        body: `Your recent metrics no longer meet the threshold for your current tier. You have 7 days to bring them back before the change to ${tierName} takes effect. We send this once, so the clock starts now.${
          reason ? `\n\nWhat shifted: ${reason}` : ""
        }`,
        ctaLabel: "Check what to fix",
        preview: "7-day window to recover your tier",
      };
    }
    // demoted
    return {
      kicker: "Tier change",
      kickerColor: emailStyles.STONE,
      headline: `Your tier is now ${tierName}${greeting}.`,
      body: `The 7-day window passed without a recovery, so we've moved you to ${tierName}. No shame in it — every tier has a path back up. Open your dashboard for the specific thing to work on.`,
      ctaLabel: "Open the dashboard",
      preview: `You're now ${tierName} on haat`,
    };
  })();

  return (
    <EmailLayout preview={config.preview}>
      <Text
        style={{
          fontSize: "11px",
          color: config.kickerColor,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        {config.kicker}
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
        {config.headline}
      </Heading>
      <Text
        style={{
          fontSize: "15px",
          lineHeight: "1.65",
          color: emailStyles.INK,
          margin: 0,
          whiteSpace: "pre-line",
        }}
      >
        {config.body}
      </Text>

      <Button
        href={dashboardUrl}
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
        {config.ctaLabel}
      </Button>

      <Text style={{ fontSize: "13px", color: emailStyles.STONE, margin: "20px 0 0" }}>
        haat tiers reward behaviour, not paperwork. Keep up the orders, the reviews, and the on-time
        deliveries — the tier climbs with you.
      </Text>
    </EmailLayout>
  );
}

SellerTierChange.PreviewProps = {
  sellerFirstName: "Priya",
  kind: "promoted",
  targetTier: "verified",
  dashboardUrl: "https://www.ganges.world/seller",
} as SellerTierEmailProps;

export default SellerTierChange;
