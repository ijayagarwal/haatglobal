import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * NotificationDigest — Plan P5.C089.
 *
 * Sent ≤ once per recipient per 24h to surface unread + un-emailed
 * notifications. Replaces the "did anything happen?" anxiety
 * sellers (and buyers) get without a real-time channel.
 */
export type NotificationDigestItem = {
  title: string;
  body?: string | null;
  href: string;
};

export type NotificationDigestProps = {
  recipientFirstName?: string | null;
  items: NotificationDigestItem[];
  /** Absolute URL the buyer / seller clicks to see the full feed. */
  feedUrl: string;
};

export function NotificationDigest({
  recipientFirstName,
  items,
  feedUrl,
}: NotificationDigestProps) {
  const greeting = recipientFirstName ? `, ${recipientFirstName}` : "";
  return (
    <EmailLayout preview={`${items.length} new on haat`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        haat · activity in your account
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
        {items.length === 1
          ? `One thing waiting${greeting}.`
          : `${items.length} things waiting${greeting}.`}
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "1.65", color: emailStyles.INK, margin: 0 }}>
        You haven't opened these yet — short rundown below.
      </Text>

      <ul style={{ margin: "20px 0 0", paddingInlineStart: "0", listStyle: "none" }}>
        {items.map((item) => (
          <li
            key={item.href + item.title}
            style={{
              padding: "10px 0",
              borderTop: `1px solid ${emailStyles.MIST}`,
            }}
          >
            <a
              href={item.href}
              style={{ color: emailStyles.INK, textDecoration: "none", fontWeight: 500 }}
            >
              {item.title}
            </a>
            {item.body && (
              <p
                style={{
                  fontSize: "13px",
                  color: emailStyles.STONE,
                  margin: "4px 0 0",
                  lineHeight: "1.55",
                }}
              >
                {item.body}
              </p>
            )}
          </li>
        ))}
      </ul>

      <Button
        href={feedUrl}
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
        Open the feed
      </Button>

      <Text
        style={{
          fontSize: "12px",
          color: emailStyles.STONE,
          margin: "32px 0 0",
        }}
      >
        We only send this digest when there's something unread for 24+ hours. Mark notifications
        read on haat and they stop landing in your inbox.
      </Text>
    </EmailLayout>
  );
}

NotificationDigest.PreviewProps = {
  recipientFirstName: "Priya",
  items: [
    {
      title: "New order on Banarasi silk wrap",
      body: "HAT-2026-001234 — ship by Jun 8.",
      href: "https://www.ganges.world/seller/orders/HAT-2026-001234",
    },
    {
      title: "Your quote was accepted",
      body: "Buyer signed the contract for 5,000 units.",
      href: "https://www.ganges.world/seller/contracts/abc-123",
    },
  ],
  feedUrl: "https://www.ganges.world/seller/notifications",
} as NotificationDigestProps;

export default NotificationDigest;
