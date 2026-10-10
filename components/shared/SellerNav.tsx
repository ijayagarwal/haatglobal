"use client";

/**
 * SellerNav — the dashboard header (Stripe/Linear reference).
 *
 * Design System v2 §07: ink background, paper text. Listings · Orders · RFQs
 * (trade only) · Payouts · Analytics · Help · Profile. Desktop: horizontal
 * top bar. Mobile: compact top bar + fixed bottom tab bar with the same core
 * items.
 *
 * showRfqs is passed by the seller layout (derived from tier === 'trade').
 */

import {
  ChartLine,
  ClipboardText,
  Megaphone,
  Package,
  Question,
  Receipt,
  Star,
  Storefront,
  User,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand/Wordmark";
import { cn } from "@/lib/utils";

type NavItem = { href: string; label: string; Icon: typeof Package };

export function SellerNav({
  showRfqs = false,
  notificationBell,
}: {
  showRfqs?: boolean;
  /** Slot for the server-rendered <NotificationBell /> (P5.C087).
   *  The seller layout fills this; the nav itself stays a client
   *  component without dragging the bell's DB queries in. */
  notificationBell?: React.ReactNode;
}) {
  const pathname = usePathname();

  const items: NavItem[] = [
    { href: "/seller/listings", label: "Listings", Icon: Storefront },
    { href: "/seller/orders", label: "Orders", Icon: Package },
    ...(showRfqs ? [{ href: "/seller/rfqs", label: "RFQs", Icon: ClipboardText }] : []),
    { href: "/seller/payouts", label: "Payouts", Icon: Receipt },
    // haat Ads — our team runs campaigns for the seller (lib/ads).
    { href: "/seller/ads", label: "Ads", Icon: Megaphone },
    { href: "/seller/reviews", label: "Reviews", Icon: Star },
    { href: "/seller/analytics", label: "Analytics", Icon: ChartLine },
  ];

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Top bar */}
      <header className="bg-ink text-paper sticky top-0 z-40">
        <nav className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-6 md:px-8">
          <div className="flex items-center gap-8">
            <Link href="/seller" aria-label="haat seller home">
              <Wordmark variant="full" size={24} tone="inverse" />
            </Link>
            <ul className="hidden items-center gap-6 md:flex">
              {items.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className={cn(
                      "text-body-sm transition-colors",
                      isActive(href) ? "text-paper" : "text-paper/60 hover:text-paper",
                    )}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center gap-1">
            {notificationBell}
            <Link
              href="/help"
              aria-label="Help"
              className="text-paper/80 hover:text-paper hover:bg-paper/10 rounded-input p-2"
            >
              <Question size={20} />
            </Link>
            <Link
              href="/seller/settings"
              aria-label="Profile & settings"
              className="text-paper/80 hover:text-paper hover:bg-paper/10 rounded-input p-2"
            >
              <User size={20} />
            </Link>
          </div>
        </nav>
      </header>

      {/* Mobile bottom tab bar */}
      <nav className="bg-ink text-paper border-paper/10 fixed inset-x-0 bottom-0 z-40 flex border-t md:hidden">
        {items.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px]",
              isActive(href) ? "text-paper" : "text-paper/55",
            )}
          >
            <Icon size={20} weight={isActive(href) ? "fill" : "regular"} />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
