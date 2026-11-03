/**
 * Auth link emails for AUTH_PROVIDER=haat (ADR-014) — the two messages
 * Supabase Auth used to send for us: confirm a new account's email, and a
 * one-time sign-in link. One template, two copies, same brand frame as
 * every other haat email.
 */

import { Button, Heading, Link, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "@/emails/components/EmailLayout";

export type AuthLinkKind = "confirm-email" | "magic-link";

const COPY: Record<
  AuthLinkKind,
  { preview: string; heading: string; body: string; button: string; footnote: string }
> = {
  "confirm-email": {
    preview: "Confirm your email to finish opening your haat account.",
    heading: "Confirm your email",
    body: "One step left: confirm this is your address and your haat account is ready.",
    button: "Confirm my email",
    footnote:
      "The link works once and expires in 24 hours. If you didn't create a haat account, ignore this email.",
  },
  "magic-link": {
    preview: "Your link to sign in to haat.",
    heading: "Sign in to haat",
    body: "Use the button below to sign in. No password needed.",
    button: "Sign me in",
    footnote:
      "The link works once and expires in an hour. If you didn't ask to sign in, ignore this email — your account is safe.",
  },
};

export function AuthLinkEmail({ kind, url }: { kind: AuthLinkKind; url: string }) {
  const copy = COPY[kind];
  return (
    <EmailLayout preview={copy.preview}>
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
        {copy.heading}
      </Heading>
      <Text style={{ fontSize: "16px", lineHeight: "1.65", color: emailStyles.INK }}>
        {copy.body}
      </Text>
      <Button
        href={url}
        style={{
          backgroundColor: emailStyles.INK,
          color: emailStyles.PAPER,
          fontSize: "15px",
          fontWeight: 500,
          padding: "14px 28px",
          borderRadius: "3px",
          textDecoration: "none",
          display: "inline-block",
          margin: "16px 0 8px",
        }}
      >
        {copy.button}
      </Button>
      <Text style={{ fontSize: "13px", lineHeight: "1.6", color: emailStyles.STONE }}>
        Button not working? Paste this into your browser:
        <br />
        <Link href={url} style={{ color: emailStyles.MADDER, wordBreak: "break-all" }}>
          {url}
        </Link>
      </Text>
      <Text style={{ fontSize: "13px", lineHeight: "1.6", color: emailStyles.STONE }}>
        {copy.footnote}
      </Text>
    </EmailLayout>
  );
}

export default AuthLinkEmail;
