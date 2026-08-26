import type { Metadata } from "next";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/contact` },
  title: "Contact",
  description: `How to reach ${siteInfo.brandName}.`,
};

/**
 * /contact — direct details (email, phone, address) over a form, because at
 * MVP we don't yet have a ticketing system and a stubbed form would be a
 * silent black hole. The proper help-desk lands in P5.C081-085 (/help).
 */
export default function ContactPage() {
  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Contact</p>
      <h1 className="font-serif text-display text-ink mb-6 leading-[1.05] tracking-[-1.5px]">
        Write to us.
      </h1>
      <p className="text-stone font-serif italic text-[20px] leading-relaxed mb-16 max-w-[560px]">
        We read everything. The fastest way to reach us is email — for now, no ticket system, no
        chatbot, just a person.
      </p>

      <dl className="grid gap-10 sm:grid-cols-2">
        <div>
          <dt className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Email</dt>
          <dd>
            <a
              href={`mailto:${siteInfo.email}`}
              className="text-ink font-serif text-[22px] hover:text-madder transition-colors"
            >
              {siteInfo.email}
            </a>
            <p className="text-body-sm text-stone mt-2">
              We aim to respond within one business day.
            </p>
          </dd>
        </div>

        <div>
          <dt className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Phone</dt>
          <dd>
            <a
              href={`tel:${siteInfo.phoneTel}`}
              className="text-ink font-serif text-[22px] hover:text-madder transition-colors"
            >
              {siteInfo.phone}
            </a>
            <p className="text-body-sm text-stone mt-2">
              Mon–Sat, 10:00 to 18:00 India Standard Time.
            </p>
          </dd>
        </div>

        <div className="sm:col-span-2">
          <dt className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Office</dt>
          <dd>
            <address className="not-italic">
              <p className="text-ink text-body leading-relaxed">
                {siteInfo.legalName}
                <br />
                {siteInfo.address.line1}
                <br />
                {siteInfo.address.city}, {siteInfo.address.state}
                <br />
                {siteInfo.address.country}
              </p>
            </address>
            <p className="text-body-sm text-stone mt-3">
              Visiting? Email a day ahead so we can make sure someone's around to show you the
              workshop and pour you a cup of tea.
            </p>
          </dd>
        </div>
      </dl>

      <div className="border-mist mt-16 border-t pt-8">
        <p className="text-body-sm text-stone">
          Selling on {siteInfo.brandName}? Operations questions go to the same email — mention your
          seller name and order number. Press: mark your subject line "Press".
        </p>
      </div>
    </main>
  );
}
