import { Button, Heading, Section, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

export type LifecycleNudgeProps = {
  audience: "buyer" | "seller";
  stage: "day3" | "day7";
  name?: string | null;
  ctaUrl: string;
};

/**
 * Lifecycle email — Plan P6.C078 + P6.C079.
 *
 * One template, four (audience × stage) variants. Brand voice:
 * single short paragraph, single CTA, no checklist creep.
 */
export function LifecycleNudge({ audience, stage, name, ctaUrl }: LifecycleNudgeProps) {
  const copy = COPY[audience][stage];
  const greeting = name ? `Hi ${name},` : "Hi,";
  return (
    <EmailLayout preview={copy.preview}>
      <Heading
        as="h1"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "24px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "16px 0 8px",
        }}
      >
        {greeting}
      </Heading>
      <Text style={{ fontSize: "16px", lineHeight: "1.65", color: emailStyles.INK }}>
        {copy.body}
      </Text>

      <Section style={{ margin: "8px 0 16px" }}>
        <Button
          href={ctaUrl}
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
          {copy.cta}
        </Button>
      </Section>
    </EmailLayout>
  );
}

const COPY = {
  seller: {
    day3: {
      preview: "Three days in. Here's the one move that lifts your listings most.",
      body: "Sellers who upload three photos per piece convert about three times as often as those with one. If you haven't added a second or third shot yet — angle, detail, close-up — your first sale is a few minutes away.",
      cta: "Open your listings",
    },
    day7: {
      preview: "A week on haat — let's get your story published.",
      body: "Buyers shop the maker more than they shop the piece. A finished story page (a paragraph of bio, two workshop photos) lifts trust + conversion for every listing under your name. Five minutes, done forever.",
      cta: "Finish your story",
    },
  },
  buyer: {
    day3: {
      preview: "Three days in. A handful of pieces we'd point you at.",
      body: "Welcome again. If you haven't browsed past the homepage yet, the GI Treasures collection is the quickest read — geographically protected, brass-stamped, the Indian government's mark of provenance.",
      cta: "Open GI Treasures",
    },
    day7: {
      preview: "A week with haat. One small ask.",
      body: "We're a small team building this in the open. If you've bought a piece or saved something — or if anything felt off — replying to this email reaches us directly. No template, no support queue.",
      cta: "Continue browsing",
    },
  },
} as const;

export default LifecycleNudge;
