/**
 * Shared React Email layout — the brand frame every haat email sits in.
 *
 * Email clients are hostile to web fonts and modern CSS, so this uses
 * table-safe structure (React Email handles inlining) and Georgia for the
 * wordmark (closest email-safe serif to Fraunces). Bone canvas, ink text,
 * editorial restraint per Design System — but robust across Gmail/Outlook/
 * Apple Mail.
 */

import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import type { ReactNode } from "react";
import { siteInfo } from "@/lib/site-info";

const BONE = "#F5F1EA";
const PAPER = "#FFFFFF";
const INK = "#14110C";
const STONE = "#7A7268";
const MIST = "#D4CFC4";
const MADDER = "#8B4A3C";
const SAGE = "#5C7F5C";
const AMBER = "#B8860B";

export function EmailLayout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: BONE,
          margin: 0,
          padding: "32px 0",
          fontFamily: "Helvetica, Arial, sans-serif",
          color: INK,
        }}
      >
        <Container
          style={{
            backgroundColor: PAPER,
            maxWidth: "560px",
            margin: "0 auto",
            borderRadius: "8px",
            border: `1px solid ${MIST}`,
            overflow: "hidden",
          }}
        >
          {/* Wordmark header */}
          <Section style={{ padding: "28px 40px 0" }}>
            <Text
              style={{
                fontFamily: "Georgia, 'Times New Roman', serif",
                fontSize: "32px",
                fontWeight: 400,
                letterSpacing: "-1px",
                color: INK,
                margin: 0,
              }}
            >
              haat
            </Text>
          </Section>

          {/* Body */}
          <Section style={{ padding: "8px 40px 32px" }}>{children}</Section>

          <Hr style={{ borderColor: MIST, margin: 0 }} />

          {/* Footer */}
          <Section style={{ padding: "24px 40px" }}>
            <Text style={{ fontSize: "13px", color: STONE, margin: "0 0 8px" }}>
              India's marketplace, to the world.
            </Text>
            <Text style={{ fontSize: "12px", color: STONE, margin: 0 }}>
              <Link href={siteInfo.url} style={{ color: MADDER, textDecoration: "none" }}>
                {siteInfo.domain}
              </Link>
              {"  ·  Every product made in India."}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export const emailStyles = { BONE, PAPER, INK, STONE, MIST, MADDER, SAGE, AMBER };
