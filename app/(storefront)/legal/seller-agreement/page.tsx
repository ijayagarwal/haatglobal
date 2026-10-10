import type { Metadata } from "next";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/legal/seller-agreement` },
  title: "Seller Agreement",
  description: `The agreement between ${siteInfo.brandName} and sellers listing on the marketplace.`,
};

/**
 * /legal/seller-agreement — Plan P6.C051.
 *
 * Draft template; counsel review pending. Shape mirrors the
 * Terms / Privacy / Returns pages so the legal layout's "draft"
 * notice + sibling links apply uniformly.
 */
export default function SellerAgreementPage() {
  return (
    <>
      <h1>Seller Agreement</h1>
      <p className="lede">The terms that govern selling on {siteInfo.brandName}.</p>

      <p>
        This Seller Agreement is between you (the seller) and{" "}
        <strong>{siteInfo.legalNameLong}</strong> (referred to as "we", "us", or "
        {siteInfo.legalName}"). By completing seller onboarding, listing a product, or accepting an
        order, you agree to these terms.
      </p>

      <h2>Eligibility</h2>
      <p>
        You must be at least 18 years old and based in India to list products on{" "}
        {siteInfo.brandName}. You must hold a valid PAN and the bank account details you supply must
        belong to you or your registered business. Verification of GST and IEC details is optional
        at onboarding but unlocks the verified and trade tiers.
      </p>

      <h2>What you can sell</h2>
      <p>
        Only goods made in India by hand or by a registered Indian manufacturer. You may not list
        goods that infringe third-party trademarks, goods on the restricted-goods list (antiques,
        ivory, wildlife products, weapons, narcotics, controlled substances), or goods that
        misrepresent their material, origin, or maker.
      </p>

      <h2>Listing standards</h2>
      <p>
        Every listing must include accurate photos of the product you will ship, an honest
        description, your HS code, and accurate dimensions and weight. You may use{" "}
        {siteInfo.brandName}'s AI Listing Creator, but the final listing is your responsibility —
        you are the publisher.
      </p>

      <h2>Pricing and marketplace margin</h2>
      <p>
        You set your price in INR — the amount you receive for each piece sold. We do not deduct a
        commission from it. Buyers see your price plus {siteInfo.brandName}'s marketplace margin
        (currently 25%), and shipping, duties and tax for their destination are added at checkout.
        The margin is how {siteInfo.brandName} is paid; when it changes, your price and what you
        receive do not. Orders placed before the margin applied settle on the commission terms in
        force when they were placed, as shown on each order in your seller dashboard.
      </p>

      <h2>Payouts</h2>
      <p>
        We settle in INR to the bank account on file. Payout schedules depend on your tier
        (currently T+10 for new, T+7 for verified, T+3 for trade). All payouts route through our
        regulated payment partner; we do not hold seller funds.
      </p>

      <h2>Fulfillment</h2>
      <p>
        You must mark each order packed within 48 hours of payment and hand it to the assigned
        carrier within 24 hours of label generation. Repeated delays may result in tier demotion.
        Logistics are provided through our carrier network at the rates the buyer paid at checkout.
      </p>

      <h2>Refunds and disputes</h2>
      <p>
        We protect buyers under a tiered returns policy. You may contest a buyer-initiated refund
        within 48 hours; contested cases are reviewed by our trust and safety team. We may issue a
        full or partial refund out of escrow at our discretion when evidence supports the buyer.
      </p>

      <h2>Compliance</h2>
      <p>
        You are responsible for compliance with Indian export law, including IEC requirements, FEMA,
        customs, and (where applicable) GST. We deduct GST TCS at the rate prescribed by law on
        every order. We may provide compliance guidance but we are not your tax or legal adviser.
      </p>

      <h2>Suspension and termination</h2>
      <p>
        We may suspend or terminate your seller account for breach of these terms, for repeated late
        fulfillment, for unresolved buyer complaints, or where required by law. You may close your
        seller account at any time; any unresolved orders and contested refunds must conclude before
        final account closure.
      </p>

      <h2>Liability</h2>
      <p>
        {siteInfo.brandName} acts as a marketplace, not as the seller of record. You are the seller
        for the purposes of consumer protection, product safety, and tax. Our aggregate liability to
        you in any 12-month period is capped at the marketplace margin and commissions we earned on
        your orders during that period.
      </p>

      <h2>Changes to this agreement</h2>
      <p>
        We may update this agreement; we will notify you by email and in the seller dashboard at
        least 14 days before changes take effect. Continued listing after the effective date is your
        acceptance of the updated terms.
      </p>

      <h2>Contact</h2>
      <p>
        Questions: <a href={`mailto:${siteInfo.email}`}>{siteInfo.email}</a>
      </p>
    </>
  );
}
