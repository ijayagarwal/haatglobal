"use client";

/**
 * Client-side account nav — applies aria-current to the link that
 * matches the current path. Server layout can't read the active route
 * without prop-drilling, so we lift the active-state logic to a tiny
 * client component.
 */

import {
  ChatCircleText,
  CreditCard,
  Gear,
  Gift,
  Handshake,
  Heart,
  House,
  Lock,
  Package as PackageIcon,
  Tag,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV: Array<{
  href: string;
  label: string;
  icon: React.ComponentType<{ size?: number; weight?: "light" | "regular" }>;
  // Exact-match anchor (e.g. /account); otherwise startsWith.
  exact?: boolean;
}> = [
  { href: "/account", label: "Account", icon: House, exact: true },
  { href: "/account/orders", label: "Orders", icon: PackageIcon },
  { href: "/account/quote-requests", label: "Quote requests", icon: Tag },
  { href: "/account/wishlist", label: "Saved", icon: Heart },
  { href: "/account/addresses", label: "Addresses", icon: House },
  { href: "/account/payment-methods", label: "Payment", icon: CreditCard },
  { href: "/account/referrals", label: "Invite friends", icon: Gift },
  { href: "/ambassador", label: "Ambassador studio", icon: Handshake },
  { href: "/account/support", label: "Support", icon: ChatCircleText },
  { href: "/account/settings", label: "Settings", icon: Gear },
  { href: "/account/security", label: "Security", icon: Lock },
];

export function AccountNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Account sections"
      className="border-mist md:bg-paper md:rounded-card -mx-6 mb-8 overflow-x-auto border-b md:mx-0 md:mb-0 md:overflow-visible md:border md:p-4"
    >
      <ul className="flex md:flex-col md:gap-1">
        {NAV.map((item) => {
          const isActive = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  // min-h-11 keeps the tap target at 44px on mobile (the
                  // horizontal-scroll variant) and matches the buyer
                  // nav's icon buttons. md+ stays at the same height
                  // anyway because the line-height + py keeps it tall.
                  isActive
                    ? "text-ink bg-bone-d/60 inline-flex min-h-11 w-full items-center gap-2 whitespace-nowrap px-4 py-2.5 text-body-sm md:rounded-xs"
                    : "text-stone hover:text-ink hover:bg-bone-d inline-flex min-h-11 w-full items-center gap-2 whitespace-nowrap px-4 py-2.5 text-body-sm transition-colors md:rounded-xs"
                }
              >
                <item.icon size={16} weight="light" />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
