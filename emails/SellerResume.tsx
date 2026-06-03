import { Button, Heading, Section, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

export type SellerResumeProps = {
  name?: string | null;
  continueUrl: string;
  nextStepLabel: string;
};

export function SellerResume({ name, continueUrl, nextStepLabel }: SellerResumeProps) {
  const greeting = name ? `Hi ${name},` : "Hi,";
  return (
    <EmailLayout preview="Pick up where you left off on haat.">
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
        Your haat onboarding is in progress. The next step is{" "}
        <strong style={{ color: emailStyles.INK }}>{nextStepLabel}</strong>. The link below picks up
        where you left off — you don't need to start over.
      </Text>

      <Section style={{ margin: "8px 0 16px" }}>
        <Button
          href={continueUrl}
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
          Resume
        </Button>
      </Section>

      <Text style={{ fontSize: "14px", lineHeight: "1.6", color: emailStyles.STONE }}>
        If you weren't expecting this — your field-rep partner sent it on your behalf, but every
        step still needs your own device (Aadhaar OTP, bank verification).
      </Text>
    </EmailLayout>
  );
}

export default SellerResume;
