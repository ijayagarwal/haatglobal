import type { Metadata } from "next";
import Link from "next/link";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  title: "Help",
  description: `Find what you need on ${siteInfo.brandName}, or reach the team.`,
};

/**
 * /help — index stub.
 *
 * The proper help corpus + AI-assist + ticketing lands in Phase 5 (P5.C081-085).
 * Until then this page is a quiet directory: a few pointers to common
 * destinations, then the direct contact details.
 */
export default function HelpPage() {
  const sections = [
    {
      label: "For buyers",
      items: [
        { href: "/account/orders", text: "View your orders" },
        { href: "/legal/returns", text: "How returns work" },
        { href: "/account", text: "Your account" },
        { href: "/contact", text: "Reach the team" },
      ],
    },
    {
      label: "For sellers",
      items: [
        { href: "/seller", text: "Open your seller dashboard" },
        { href: "/sell", text: "Become a seller" },
        { href: "/legal/terms", text: "Seller terms" },
        { href: "/contact", text: "Reach the team" },
      ],
    },
    {
      label: "For business buyers",
      items: [
        { href: "/b2b", text: "Submit a request for quote (RFQ)" },
        { href: "/contact", text: "Reach the team" },
      ],
    },
  ];

  return (
    <main className="mx-auto max-w-[860px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-4 uppercase tracking-[2px]">Help</p>
      <h1 className="font-serif text-display text-ink mb-6 leading-[1.05] tracking-[-1.5px]">
        How can we help?
      </h1>
      <p className="text-stone font-serif italic text-[20px] leading-relaxed mb-12 max-w-[620px]">
        A full help library arrives with our first orders. For now, here's where most paths lead —
        and a direct line to the team for anything else.
      </p>

      <div className="border-mist grid gap-10 border-t pt-12 md:grid-cols-3">
        {sections.map((section) => (
          <div key={section.label}>
            <h2 className="text-label text-ink mb-4 font-semibold uppercase tracking-[2px]">
              {section.label}
            </h2>
            <ul className="flex flex-col gap-3">
              {section.items.map((item) => (
                <li key={`${section.label}-${item.href}-${item.text}`}>
                  <Link
                    href={item.href}
                    className="text-body text-stone hover:text-ink transition-colors underline-offset-4 hover:underline"
                  >
                    {item.text}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-mist mt-16 border-t pt-12">
        <h2 className="text-label text-ink mb-3 font-semibold uppercase tracking-[2px]">
          Still need a person?
        </h2>
        <p className="text-body text-stone mb-2 max-w-prose">
          Write to{" "}
          <a
            href={`mailto:${siteInfo.email}`}
            className="text-madder underline underline-offset-2 hover:text-ink"
          >
            {siteInfo.email}
          </a>
          . We read everything and respond within a business day.
        </p>
        <p className="text-body-sm text-stone">
          Or call {siteInfo.phone}, Mon–Sat, 10:00 to 18:00 IST.
        </p>
      </div>
    </main>
  );
}
