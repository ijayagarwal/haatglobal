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
// Newsletter — stub form; Server Action lands in P3.C074
// ---------------------------------------------------------------------------

function Newsletter() {
  return (
    <form
      action="/api/v1/newsletter"
      method="post"
      className="flex w-full max-w-[420px] flex-col gap-3"
      aria-label="Newsletter signup"
    >
      <label htmlFor="footer-newsletter-email" className="text-body-sm text-stone">
        Receive the haat journal — a quiet edit every other Sunday. No promotions.
      </label>
      <div className="flex gap-2">
        <input
          id="footer-newsletter-email"
          type="email"
          name="email"
          required
          placeholder="your@email.com"
          autoComplete="email"
          className="border-ink bg-paper text-ink placeholder:text-stone focus:border-madder rounded-input flex-1 border-b px-0 py-2 text-base outline-none"
        />
        <button
          type="submit"
          className="bg-ink text-paper rounded-button hover:bg-ink-soft px-4 py-2 text-[14px] font-medium"
        >
          Subscribe
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Currency & language picker stubs — replaced in P1.C061/C062
// ---------------------------------------------------------------------------

function LocalePickersStub() {
  return (
    <div className="flex items-center gap-3 text-[13px]">
      {/* P1.C061 will replace with <CurrencyPicker /> */}
      <button
        type="button"
        className="border-mist hover:border-stone text-stone rounded-pill border px-3 py-1.5"
        aria-label="Change currency"
        disabled
      >
        USD · $
      </button>
      {/* P1.C062 will replace with <LanguagePicker /> */}
      <button
        type="button"
        className="border-mist hover:border-stone text-stone rounded-pill border px-3 py-1.5"
        aria-label="Change language"
        disabled
      >
        English
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Footer
// ---------------------------------------------------------------------------

export function Footer({ className, ...rest }: ComponentPropsWithoutRef<"footer">) {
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
          <Newsletter />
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

        {/* Base band — pickers + copyright */}
        <div className="border-mist flex flex-col gap-6 border-t pt-8 md:flex-row md:items-center md:justify-between">
          <p className="text-caption text-stone">
            © {new Date().getFullYear()} haat · Every product made in India. Shipping worldwide,
            with care.
          </p>
          <LocalePickersStub />
        </div>
      </div>
    </footer>
  );
}
