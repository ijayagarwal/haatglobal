import type { Metadata } from "next";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/legal/terms` },
  title: "Terms of Use",
  description: `The terms that govern your use of ${siteInfo.brandName}.`,
};

export default function TermsPage() {
  return (
    <>
      <h1>Terms of Use</h1>
      <p className="lede">The agreement between you and {siteInfo.legalName}.</p>

      <p>
        These Terms govern your access to and use of <strong>{siteInfo.brandName}</strong>, the
        marketplace operated by <strong>{siteInfo.legalNameLong}</strong> (referred to here as "we",
        "us", or "{siteInfo.legalName}"). By creating an account, listing a product, or placing an
        order, you agree to these Terms.
      </p>

      <h2>Who we are</h2>
      <p>
        {siteInfo.brandName} is a global marketplace for products made in India. We connect verified
        Indian sellers with buyers in 75+ countries. Our office is at {siteInfo.address.full}.
      </p>

      <h2>Your account</h2>
      <p>You can use {siteInfo.brandName} as one of three account types:</p>
      <ul>
        <li>
          <strong>Buyer.</strong> You browse, purchase, and review products.
        </li>
        <li>
          <strong>Seller.</strong> You list and ship products to buyers worldwide. Additional terms
          apply — see the Seller Agreement on this page once finalised.
        </li>
        <li>
          <strong>Business buyer.</strong> You source in volume via RFQ.
        </li>
      </ul>
      <p>
        You're responsible for keeping your credentials safe and for everything that happens on your
        account. We may suspend an account that violates these Terms.
      </p>

      <h2>What you can buy</h2>
      <p>
        Every product on {siteInfo.brandName} is made in India by a verified seller. Product prices
        are shown in your currency; shipping, import duties, and taxes are itemised at checkout so
        the total you pay is the total you see — no surprises at delivery. Where we can't deliver
        duty-paid, we say so on the product page.
      </p>

      <h2>Payments &amp; escrow</h2>
      <p>
        Buyers pay in their local currency. Funds are held in escrow and released to the seller
        after delivery is confirmed (or after the dispute window closes, whichever comes first).
        Sellers in India are paid in INR.
      </p>

      <h2>Returns &amp; refunds</h2>
      <p>
        See our <a href="/legal/returns">Returns Policy</a> for the full breakdown of how damaged,
        wrong, or missing items are handled.
      </p>

      <h2>Prohibited items</h2>
      <p>
        Antiques without certified provenance, ivory, wildlife products, weapons, narcotics,
        counterfeits, and items that violate Indian export law or the destination country's import
        law are not permitted. Listings flagged for these are held for review.
      </p>

      <h2>Intellectual property</h2>
      <p>
        Sellers retain ownership of their product imagery and descriptions. By listing on{" "}
        {siteInfo.brandName}, sellers grant us a licence to display that content for the purpose of
        operating the marketplace.
      </p>

      <h2>Limitations</h2>
      <p>
        We act as a marketplace. Where the cause of a problem is the seller, the carrier, or the
        destination customs authority, we will help resolve it — but we are not a party to the
        underlying sale. To the maximum extent allowed by law, our liability is limited to the value
        of the order in question.
      </p>

      <h2>Changes</h2>
      <p>
        We may update these Terms as the marketplace evolves. Material changes will be announced by
        email or a banner at sign-in. Continued use after a change means acceptance.
      </p>

      <h2>Governing law</h2>
      <p>
        These Terms are governed by the laws of India, with exclusive jurisdiction in the courts at
        Jaipur, Rajasthan.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these Terms? Write to{" "}
        <a href={`mailto:${siteInfo.email}`}>{siteInfo.email}</a>.
      </p>

      <h3>Last updated</h3>
      <p>{siteInfo.legalDraftedOn} — draft, pending counsel review.</p>
    </>
  );
}
