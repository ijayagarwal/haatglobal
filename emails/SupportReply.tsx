import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * SupportReply — a human from the haat team answered a support ticket.
 *
 * The reply body travels IN the email, not just a link: guest tickets have
 * no account to log into, so the answer has to be readable right here. Users
 * with an account also get a button through to the thread, where they can
 * post a follow-up.
 */
export type SupportReplyProps = {
  name?: string | null;
  subject: string;
  replyBody: string;
  /** Thread URL — omitted for guest tickets (no account to sign into). */
  viewUrl?: string | null;
  /** Where to write back when there's no account thread. */
  replyToEmail: string;
};

export function SupportReply({
  name,
  subject,
  replyBody,
  viewUrl,
  replyToEmail,
}: SupportReplyProps) {
  const greeting = name ? `We've replied, ${name}.` : "We've replied.";
  return (
    <EmailLayout preview={`Re: ${subject}`}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        Support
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
        About your ticket: <strong>{subject}</strong>
      </Text>

      <Text
        style={{
          fontSize: "15px",
          lineHeight: "1.7",
          color: emailStyles.INK,
          margin: "16px 0 0",
          padding: "16px 20px",
          backgroundColor: emailStyles.PAPER,
          borderRadius: "4px",
          whiteSpace: "pre-line",
        }}
      >
        {replyBody}
      </Text>

      {viewUrl ? (
        <>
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
            Read and reply
          </Button>
          <Text
            style={{ fontSize: "13px", lineHeight: "1.6", color: emailStyles.STONE, margin: 0 }}
          >
            Anything else to add? Open the thread and write back — we'll pick it up from there.
          </Text>
        </>
      ) : (
        <Text
          style={{
            fontSize: "13px",
            lineHeight: "1.6",
            color: emailStyles.STONE,
            margin: "24px 0 0",
          }}
        >
          Anything else to add? Just reply to this email and it reaches the same person at{" "}
          {replyToEmail}.
        </Text>
      )}
    </EmailLayout>
  );
}

SupportReply.PreviewProps = {
  name: "Meera",
  subject: "Order HAT-2026-001234 stuck in customs",
  replyBody:
    "Thanks for flagging this — I've chased the carrier and your parcel cleared customs this morning.\n\nIt's back in transit and should reach you by Friday. The tracking page will update within a few hours.",
  viewUrl: "https://haatglobal.com/account/support",
  replyToEmail: "namaste@haatglobal.com",
} as SupportReplyProps;

export default SupportReply;
