import { Button, Heading, Text } from "@react-email/components";
import { siteInfo } from "@/lib/site-info";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

export type WelcomeBuyerProps = {
  name?: string;
  shopUrl?: string;
};

export function WelcomeBuyer({ name, shopUrl = siteInfo.url }: WelcomeBuyerProps) {
  const greeting = name ? `Welcome, ${name}.` : "Welcome to haat.";
  return (
    <EmailLayout preview="Welcome to haat — India's marketplace, to the world.">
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
        You now have a front-row seat to the work of India's finest makers — handwoven textiles,
        heritage homeware, spices, and craft, sent anywhere in the world.
      </Text>
      <Text style={{ fontSize: "16px", lineHeight: "1.65", color: emailStyles.INK }}>
        One promise as you browse: prices are clear and honest. Shipping starts from ₹250, and your
        full delivered total — shipping, duties, taxes — is itemised before you pay. No surprises at
        your door.
      </Text>
      <Button
        href={shopUrl}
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
        Start exploring
      </Button>
    </EmailLayout>
  );
}

export default WelcomeBuyer;
