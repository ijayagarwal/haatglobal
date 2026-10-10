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

import {
  CreditCard,
  InstagramLogo,
  LinkedinLogo,
  PaypalLogo,
} from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";
import { Wordmark } from "@/components/brand/Wordmark";
import { CurrencyPicker } from "@/components/shared/CurrencyPicker";
import { LanguagePicker } from "@/components/shared/LanguagePicker";
import { NewsletterForm } from "@/components/shared/NewsletterForm";
import { t } from "@/lib/i18n/t";
import { resolveCurrency } from "@/lib/preferences/currency";
import { siteInfo } from "@/lib/site-info";

// Social profiles surfaced as icon links — driven by siteInfo so the footer,
// Organization JSON-LD, and any future surface stay in sync. Only claimed
// handles render.
const SOCIAL_LINKS = [
  siteInfo.social.instagram && {
    href: siteInfo.social.instagram,
    label: "haat on Instagram",
    Icon: InstagramLogo,
  },
  siteInfo.social.linkedin && {
    href: siteInfo.social.linkedin,
    label: "haat on LinkedIn",
    Icon: LinkedinLogo,
  },
].filter((s): s is { href: string; label: string; Icon: typeof InstagramLogo } => Boolean(s));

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
      { label: "Collections", href: "/collections" },
      { label: "Request a category", href: "/c#vote" },
      { label: "Wishlist", href: "/account/wishlist" },
    ],
  },
  {
    heading: "Stories",
    items: [
      { label: "Artisan stories", href: "/stories" },
      { label: "The haat journal", href: "/journal" },
      { label: "Guides", href: "/guides" },
      { label: "Become an ambassador", href: "/ambassadors" },
    ],
  },
  {
    heading: "Sell on haat",
    items: [
      { label: "The First Hundred", href: "/first-hundred" },
      { label: "Become a seller", href: "/sell" },
      { label: "Seller resources", href: "/sell/resources" },
      { label: "Compliance help", href: "/sell/compliance" },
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
      {/* Tightened rhythm: the old py-24 / py-12 stack made the footer read
          as mostly empty space. Same content, less air. */}
      <div className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-12">
        {/* Top band — wordmark + newsletter */}
        <div className="border-mist grid grid-cols-1 gap-8 border-b pb-8 md:grid-cols-[1fr_minmax(0,_420px)] md:gap-16">
          <div>
            <Wordmark variant="full" size={44} />
            <p className="text-body text-stone mt-4 max-w-prose font-serif italic">
              India's marketplace, to the world.
            </p>
            <p className="text-body-sm text-stone mt-3 max-w-prose">
              A premium global marketplace for products made in India — every seller verified, every
              price clear, every story honest.
            </p>
            {SOCIAL_LINKS.length > 0 && (
              <div className="mt-4 flex items-center gap-2">
                {SOCIAL_LINKS.map(({ href, label, Icon }) => (
                  <a
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={label}
                    className="text-stone hover:text-ink hover:bg-bone inline-flex h-10 w-10 items-center justify-center rounded-pill transition-colors"
                  >
                    <Icon size={22} weight="regular" aria-hidden />
                  </a>
                ))}
              </div>
            )}
          </div>
          <NewsletterForm />
        </div>

        {/* Link grid */}
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-7 py-8 md:grid-cols-5">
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

        {/* Support + pickers — one quiet row above the base band. */}
        <div className="border-mist flex flex-col gap-3 border-t pt-5 md:flex-row md:items-center md:justify-between">
          <div className="text-caption text-stone">
            For any queries, email us at{" "}
            <a
              href="mailto:support@ganges.world"
              className="text-stone hover:text-ink underline underline-offset-4 transition-colors"
            >
              support@ganges.world
            </a>{" "}
            or{" "}
            <Link
              href="/help/contact"
              className="text-stone hover:text-ink underline underline-offset-4 transition-colors"
            >
              raise a support ticket
            </Link>
            .
          </div>
          <div className="flex items-center gap-4">
            <CurrencyPicker current={currency} />
            <LanguagePicker />
          </div>
        </div>

        {/* Base band — copyright (start) + accepted payments (end). The
            badges are paper chips on the bone-d footer so they stand out
            without shouting. */}
        <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <p className="text-caption text-stone">
            © {new Date().getFullYear()} haat · {t("footer.madeInIndia")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-caption text-stone me-1 uppercase tracking-[1.5px]">
              We accept
            </span>
            <span className="border-mist bg-paper text-ink inline-flex h-8 items-center gap-1.5 rounded-input border px-3 text-caption font-semibold">
              <PaypalLogo size={16} weight="bold" aria-hidden />
              PayPal
            </span>
            <span className="border-mist bg-paper text-ink inline-flex h-8 items-center rounded-input border px-3 text-caption font-semibold tracking-[0.5px]">
              VISA
            </span>
            <span className="border-mist bg-paper text-ink inline-flex h-8 items-center rounded-input border px-3 text-caption font-semibold">
              Mastercard
            </span>
            <span className="border-mist bg-paper text-ink inline-flex h-8 items-center gap-1.5 rounded-input border px-3 text-caption font-semibold">
              <CreditCard size={16} weight="bold" aria-hidden />
              Amex
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
