import type { Metadata } from "next";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/legal/privacy` },
  title: "Privacy Policy",
  description: `How ${siteInfo.brandName} collects, uses, and protects your information.`,
};

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="lede">What we collect, why, and your choices.</p>

      <p>
        This Policy explains how <strong>{siteInfo.legalName}</strong> handles personal information
        when you use <strong>{siteInfo.brandName}</strong>. We try to collect as little as we
        reasonably can, and to be plain about what we do with it.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <strong>Account details.</strong> Name, email, password (hashed), phone, country.
        </li>
        <li>
          <strong>Order details.</strong> Shipping address, items purchased, payment method
          fingerprint (we never store your full card number).
        </li>
        <li>
          <strong>Seller verification.</strong> For sellers only — PAN, Aadhaar reference, GST/IEC
          numbers, bank account. Sensitive identifiers are stored encrypted.
        </li>
        <li>
          <strong>Usage data.</strong> Pages viewed, search queries, device + browser, IP-derived
          country. We use this to make the marketplace work and to find bugs. The country is looked
          up on our own servers using <a href="https://db-ip.com">IP Geolocation by DB-IP</a>{" "}
          (licensed under CC BY 4.0); your address is not sent to anyone for this.
        </li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run your account and fulfil your orders.</li>
        <li>To verify seller identity and comply with Indian export regulations.</li>
        <li>To recommend products you might like (signed-in users only; you can turn this off).</li>
        <li>To send transactional emails. Marketing emails are opt-in.</li>
        <li>To detect and prevent fraud.</li>
      </ul>

      <h2>Who we share with</h2>
      <p>
        We share data only with parties that help us deliver the service — payment processors,
        shipping carriers, identity verifiers, our hosting and email providers, our analytics tools.
        We do not sell your information.
      </p>

      <h2>Where data lives</h2>
      <p>
        Our database and authenticated sessions are hosted in Mumbai, India. Some service providers
        process data in the European Union or the United States; in those cases, contractual
        safeguards apply.
      </p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Account data — for the life of your account, plus 90 days after deletion.</li>
        <li>Order records — 7 years (Indian tax law).</li>
        <li>KYC records — 5 years from last activity (FEMA / RBI guidance).</li>
        <li>Analytics — aggregated and anonymised after 13 months.</li>
      </ul>

      <h2>Your rights</h2>
      <p>You can ask us to:</p>
      <ul>
        <li>Show you the data we hold about you.</li>
        <li>Correct anything that's wrong.</li>
        <li>Delete your account (some records must be retained for tax/legal reasons).</li>
        <li>Stop sending you marketing email.</li>
      </ul>
      <p>
        Write to <a href={`mailto:${siteInfo.email}`}>{siteInfo.email}</a> and we will respond
        within 30 days.
      </p>

      <h2>Cookies</h2>
      <p>
        See our <a href="/legal/cookies">Cookie Policy</a> for the full list. The short version: we
        set cookies that keep you signed in and remember your currency. Marketing cookies are
        opt-in.
      </p>

      <h2>Children</h2>
      <p>{siteInfo.brandName} is not for people under 18.</p>

      <h2>Contact</h2>
      <p>
        Privacy questions or requests: <a href={`mailto:${siteInfo.email}`}>{siteInfo.email}</a>.
        Postal: {siteInfo.address.full}.
      </p>

      <h3>Last updated</h3>
      <p>{siteInfo.legalDraftedOn} — draft, pending counsel review.</p>
    </>
  );
}
