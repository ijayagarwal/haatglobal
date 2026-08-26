import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/sell/compliance` },
  title: "Compliance help for sellers",
  description: `What you need to start selling on ${siteInfo.brandName} — GST, IEC, FEMA-ready bank, and the documents we verify.`,
};

/**
 * /sell/compliance — plain-English guide to the documents we verify
 * before a seller account goes live, and the optional ones that
 * unlock the Verified + Trade tiers.
 *
 * Single-column editorial layout, same as /about + /press. No
 * compliance wizard yet (that's the dedicated /seller/compliance
 * dashboard surface in P5.C076-080); this is the marketing-facing
 * "what you'll need" reference.
 */
export default function SellerCompliancePage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Compliance</p>
      <h1 className="font-serif text-display text-ink mb-6 leading-[1.05] tracking-[-1.5px]">
        What you'll need to sell.
      </h1>
      <p className="text-stone font-serif italic text-[18px] md:text-[20px] leading-relaxed mb-12 max-w-[560px]">
        Honest about what we verify before a seller account goes live, and what unlocks the higher
        trust tiers. No legalese.
      </p>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">To create an account</h2>
        <p className="text-body text-stone leading-relaxed mb-4">
          Every seller account passes through a verification step before the first listing can go
          live. You'll need:
        </p>
        <ul className="text-body text-stone flex flex-col gap-2 leading-relaxed">
          <li>
            <span className="text-ink">Identity</span> — Aadhaar (we send an OTP to the phone you
            register with) or PAN with a cancelled cheque image.
          </li>
          <li>
            <span className="text-ink">Business basics</span> — name, business type, primary craft,
            city/state/pincode.
          </li>
          <li>
            <span className="text-ink">Indian bank account</span> — name + IFSC + account number. We
            verify with a small penny-drop deposit (refunded automatically) so payouts always land
            in the right place.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">To unlock Verified tier</h2>
        <p className="text-body text-stone leading-relaxed mb-4">
          After five clean orders, we promote your shop to Verified — visible on every listing, and
          payouts move from a ten-day cycle to a seven-day one. To qualify you'll also need:
        </p>
        <ul className="text-body text-stone flex flex-col gap-2 leading-relaxed">
          <li>
            <span className="text-ink">GST registration</span> — required for most categories above
            the threshold. We accept the 15-digit GSTIN; verification is instant.
          </li>
          <li>
            <span className="text-ink">IEC code</span> — the 10-digit Importer-Exporter Code from
            DGFT. Mandatory for exporting outside India.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">To unlock Trade tier</h2>
        <p className="text-body text-stone leading-relaxed mb-4">
          Trade is for export-ready sellers who can take RFQs from global business buyers. In
          addition to Verified-tier requirements, we look for:
        </p>
        <ul className="text-body text-stone flex flex-col gap-2 leading-relaxed">
          <li>
            <span className="text-ink">FEMA-ready bank</span> — bank account configured to receive
            foreign currency settlements. Your bank can flip a switch.
          </li>
          <li>
            <span className="text-ink">Export references</span> — at least one prior shipment
            outside India, or a third-party factory audit. Quality is checked, not gatekept.
          </li>
          <li>
            <span className="text-ink">Certifications, where they apply</span> — ISO 9001, FSSAI
            (food), APEDA (agri), BIS (gems & jewellery), Fair Trade, Organic, OEKO-TEX. Not every
            category requires every cert.
          </li>
        </ul>
      </section>

      <section className="mb-14">
        <h2 className="font-serif text-h2 text-ink mb-4 leading-tight">A few honest notes</h2>
        <ul className="text-body text-stone flex flex-col gap-3 leading-relaxed">
          <li>
            We do not file your taxes or your customs paperwork. We give you what you need to file
            them yourself or hand to your CA.
          </li>
          <li>
            We do not represent you in disputes with the GSTN, DGFT, or your bank. The audit log on
            every transaction is yours to download as evidence.
          </li>
          <li>
            We do verify every cert claim — GI Tags only stamp when the official Indian registry
            confirms them. Misrepresentations are grounds for delisting.
          </li>
        </ul>
      </section>

      <div className="border-mist mt-16 flex flex-col gap-4 border-t pt-12 sm:flex-row sm:items-center sm:gap-6">
        <Button asChild size="lg">
          <Link href="/seller/signup/account">Start your shop</Link>
        </Button>
        <Link
          href="/sell"
          className="text-body-sm text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
        >
          Back to seller overview
        </Link>
      </div>
    </main>
  );
}
