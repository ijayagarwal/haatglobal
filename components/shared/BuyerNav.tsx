"use client";

/**
 * BuyerNav — the editorial storefront header.
 *
 * Design System v2 §07: logo · Categories · Stories · Collections · Business ·
 * search · currency · account · cart. Sticky, 64px, bone background, ink text.
 * A hairline border fades in on scroll (no shadow). Mobile collapses the
 * primary links into a slide-down menu.
 *
 * Cart count wires to the cart store in P1.C083; currency picker is the stub
 * replaced in P1.C061.
 */

import { List, MagnifyingGlass, User, X } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Wordmark } from "@/components/brand/Wordmark";
import { SearchPalette } from "@/components/buyer/search/SearchPalette";
import { CartButton } from "@/components/cart/CartButton";
import { CountryPicker } from "@/components/shared/CountryPicker";
import { CurrencyPicker } from "@/components/shared/CurrencyPicker";
import { MobileDestinationButton } from "@/components/shared/MobileDestinationButton";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/c", label: "Categories" },
  { href: "/stories", label: "Stories" },
  { href: "/collections", label: "Collections" },
];

// Sell-on-haat lives separately from LINKS so it can render as a
// visually-distinct CTA (outlined pill) rather than a plain link —
// it points the seller-side of the marketplace at the most likely
// recruitment moment (any page on the buyer surface).
const SELL_HREF = "/sell";
const SELL_LABEL = "Sell on haat";

export function BuyerNav({
  currency = "USD",
  country = "US",
  sellHref = SELL_HREF,
  sellLabel = SELL_LABEL,
}: {
  currency?: string;
  country?: string;
  /** Where the Sell CTA points — the dashboard for a signed-in seller,
   *  the marketing page otherwise. Resolved server-side in the layout so a
   *  seller skips the signup-funnel redirect hop. */
  sellHref?: string;
  sellLabel?: string;
}) {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the mobile menu on navigation.
  // biome-ignore lint/correctness/useExhaustiveDependencies: close on path change
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  return (
    <header
      className={cn(
        "bg-bone sticky top-0 z-40 transition-colors duration-200",
        scrolled ? "border-mist border-b" : "border-b border-transparent",
      )}
    >
      <nav className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-6 md:px-8">
        {/* Left: mobile menu toggle + wordmark */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="text-ink -ms-1 inline-flex h-11 w-11 items-center justify-center md:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
          >
            {menuOpen ? <X size={22} /> : <List size={22} />}
          </button>
          <Link href="/" aria-label="haat home" className="inline-flex items-center">
            <Wordmark variant="full" size={26} />
          </Link>
        </div>

        {/* Center: primary links (desktop) */}
        <ul className="hidden items-center gap-8 md:flex">
          {LINKS.map((link) => {
            const active = pathname.startsWith(link.href) && link.href !== "/";
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className={cn(
                    "text-body-sm transition-colors",
                    active ? "text-ink" : "text-stone hover:text-ink",
                  )}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>

        {/* Right: utilities */}
        <div className="flex items-center gap-1">
          {/* Sell-on-haat CTA — desktop only. Outlined pill in ink so it
              reads as a deliberate action without competing with the
              cart / account icons. Hidden on mobile to keep the nav
              row compact; the mobile menu carries it as a list item. */}
          <Link
            href={sellHref}
            className="border-ink/80 text-ink hover:bg-ink hover:text-paper me-2 hidden h-9 items-center rounded-pill border px-4 text-body-sm font-medium transition-colors md:inline-flex"
          >
            {sellLabel}
          </Link>
          <button
            type="button"
            aria-label="Open search"
            onClick={() => setSearchOpen(true)}
            className="text-ink hover:bg-bone-d rounded-input inline-flex h-11 w-11 items-center justify-center"
          >
            <MagnifyingGlass size={20} />
          </button>
          {/* Mobile: one combined Destination button that opens a bottom
              sheet with both country + currency. Desktop: the two
              standalone inline pickers — same actions, more room. */}
          <MobileDestinationButton country={country} currency={currency} />
          <div className="hidden md:flex md:items-center md:gap-1">
            <CountryPicker current={country} />
            <CurrencyPicker current={currency} />
          </div>
          <Link
            href="/account"
            aria-label="Account"
            className="text-ink hover:bg-bone-d rounded-input inline-flex h-11 w-11 items-center justify-center"
          >
            <User size={20} />
          </Link>
          <CartButton />
        </div>
      </nav>

      {/* Mobile slide-down menu */}
      {menuOpen && (
        <div className="border-mist bg-bone border-t md:hidden">
          <ul className="mx-auto flex max-w-[1280px] flex-col px-6 py-2">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  // min-h-11 + flex-items-center pins the tap target at
                  // 44px without changing the visual weight (was py-3
                  // → 40px, just under the touch minimum).
                  className="text-body text-ink flex min-h-11 items-center"
                  onClick={() => setMenuOpen(false)}
                >
                  {link.label}
                </Link>
              </li>
            ))}
            <li className="border-mist mt-2 border-t pt-3">
              <Link
                href={sellHref}
                className="border-ink/80 text-ink hover:bg-ink hover:text-paper inline-flex h-11 items-center rounded-pill border px-5 text-body-sm font-medium transition-colors"
                onClick={() => setMenuOpen(false)}
              >
                {sellLabel}
              </Link>
            </li>
          </ul>
        </div>
      )}

      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}
