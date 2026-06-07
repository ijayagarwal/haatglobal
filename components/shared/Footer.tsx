/**
 * <Footer /> — site-wide footer.
 *
 * Source of truth: Design System v2 §09 B-01 footer description.
 *   "Generous, multi-column. Links to Categories, About, Stories, B2B, Help,
 *   Press, Legal. Currency & language selector. Newsletter signup with
 *   one-line description. haat wordmark in ink."
 *
 * Currency/language picker components arrive in P1.C061-C065 as Client
 * Components. Newsletter form posts to a Server Action added in P3.C074.
 *
 * No copy outside lib/i18n yet — strings live here as constants until the
 * t() helper lands in P1.C047. They are marked with a comment for grep.
 */

import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";
import { Wordmark } from "@/components/brand/Wordmark";
import { CurrencyPicker } from "@/components/shared/CurrencyPicker";
import { LanguagePicker } from "@/components/shared/LanguagePicker";
import { NewsletterForm } from "@/components/shared/NewsletterForm";
import { t } from "@/lib/i18n/t";
import { resolveCurrency } from "@/lib/preferences/currency";
import { siteInfo } from "@/lib/site-info";

// i18n-pending: footer strings will move to lib/i18n/bundles/en.ts in P1.C046

type LinkGroup = {
  heading: string;
  items: Array<{ label: string; href: string }>;
};

const linkGroups: LinkGroup[] = [
  {
    heading: "Shop",
    items: [
      { label: "All categories", href: "/c" },
      { label: "GI Treasures", href: "/collections/gi-treasures" },
      { label: "Just landed", href: "/c?sort=new" },
      { label: "Wishlist", href: "/account/wishlist" },
    ],
  },
  {
    heading: "Stories",
    items: [
      { label: "Artisan stories", href: "/stories" },
      { label: "Collections", href: "/collections" },
      { label: "The haat journal", href: "/journal" },
    ],
  },
  {
    heading: "Sell on haat",
    items: [
      { label: "Become a seller", href: "/sell" },
      { label: "Seller resources", href: "/sell/resources" },
      { label: "Compliance help", href: "/sell/compliance" },
      { label: "Pricing & tiers", href: "/sell/tiers" },
    ],
  },
  {
    heading: "Business (B2B)",
    items: [
      { label: "Request a quote", href: "/b2b" },
      { label: "Trade-tier sellers", href: "/b2b/sellers" },
      { label: "Sample orders", href: "/b2b/samples" },
    ],
  },
  {
    heading: "Company",
    items: [
      { label: "About haat", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Press", href: "/press" },
      { label: "Help centre", href: "/help" },
    ],
  },
  {
    heading: "Legal",
    items: [
      { label: "Terms", href: "/legal/terms" },
      { label: "Privacy", href: "/legal/privacy" },
      { label: "Returns policy", href: "/legal/returns" },
      { label: "Cookie preferences", href: "/legal/cookies" },
    ],
  },
];

// ---------------------------------------------------------------------------
// Footer
// ---------------------------------------------------------------------------

export async function Footer({ className, ...rest }: ComponentPropsWithoutRef<"footer">) {
  const currency = await resolveCurrency();
  return (
    <footer className={`bg-bone-d border-mist mt-24 border-t ${className ?? ""}`} {...rest}>
      <div className="mx-auto max-w-[1280px] px-6 py-16 md:px-16 md:py-24">
        {/* Top band — wordmark + newsletter */}
        <div className="border-mist grid grid-cols-1 gap-12 border-b pb-12 md:grid-cols-[1fr_minmax(0,_420px)] md:gap-24">
          <div>
            <Wordmark variant="full" size={56} />
            <p className="text-body text-stone mt-6 max-w-prose font-serif italic">
              India's marketplace, to the world.
            </p>
            <p className="text-body-sm text-stone mt-4 max-w-prose">
              A premium global marketplace for products made in India — every seller verified, every
              price all-inclusive, every story honest.
            </p>
          </div>
          <NewsletterForm />
        </div>

        {/* Link grid */}
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-10 py-12 md:grid-cols-6">
          {linkGroups.map((group) => (
            <div key={group.heading}>
              <h3 className="text-label text-ink mb-4 font-semibold uppercase tracking-[2px]">
                {group.heading}
              </h3>
              <ul className="flex flex-col gap-2.5">
                {group.items.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-body-sm text-stone hover:text-ink transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/*
         * Data Protection contact — Plan P6.C054. Per DPDP §10
         * (India) and GDPR Art. 37 (EU) we have to expose a
         * reachable DPO. Surfaced as a quiet line above copyright
         * so privacy-conscious users find it without nav noise.
         */}
        <div className="border-mist text-caption text-stone border-t pt-8 pb-4">
          Data protection enquiries:{" "}
          <a
            href={`mailto:${siteInfo.dpo.email}`}
            className="text-stone hover:text-ink underline underline-offset-4 transition-colors"
          >
            {siteInfo.dpo.email}
          </a>{" "}
          ({siteInfo.dpo.name}, Data Protection Officer).
        </div>

        {/* Base band — pickers + copyright */}
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <p className="text-caption text-stone">
            © {new Date().getFullYear()} haat · {t("footer.madeInIndia")}
          </p>
          <div className="flex items-center gap-4">
            <CurrencyPicker current={currency} />
            <LanguagePicker />
          </div>
        </div>
      </div>
    </footer>
  );
}
