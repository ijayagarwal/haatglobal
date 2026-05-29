import { Button, Heading, Section, Text } from "@react-email/components";
import { siteInfo } from "@/lib/site-info";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

export type WelcomeSellerProps = {
  name?: string;
  continueUrl?: string;
};

export function WelcomeSeller({
  name,
  continueUrl = `${siteInfo.url}/seller/signup/business`,
}: WelcomeSellerProps) {
  const greeting = name ? `Welcome to haat, ${name}.` : "Welcome to haat.";
  return (
    <EmailLayout preview="Your shop is taking shape — a few steps to go live.">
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
        You're a few minutes from reaching buyers in 75+ countries. We handle the hard parts —
        language, compliance, duties, logistics — so you can focus on what you make.
      </Text>

      <Section style={{ margin: "8px 0 16px" }}>
        <Text style={{ fontSize: "15px", lineHeight: "1.7", color: emailStyles.STONE, margin: 0 }}>
          What's next:
        </Text>
        <Text
          style={{ fontSize: "15px", lineHeight: "1.8", color: emailStyles.INK, margin: "4px 0 0" }}
        >
          1. Add your business basics
          <br />
          2. Verify your identity (60-second Aadhaar OTP)
          <br />
          3. Add your bank account for INR payouts
          <br />
          4. List your first product — our AI writes it from a photo + a few words
        </Text>
      </Section>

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
        Continue setting up
      </Button>
    </EmailLayout>
  );
}

export default WelcomeSeller;
