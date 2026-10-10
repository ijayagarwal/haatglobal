"use client";

/**
 * <AdminNav /> — the admin's map of the marketplace.
 *
 * Fifteen-plus flat links in a wrapping row was the old nav: no grouping, no
 * sense of what needs doing, no way to find "payouts" without reading all of
 * them. Now: six groups in the order an operator thinks (what needs me →
 * money → catalogue → people → growth → settings), an icon per destination,
 * and a live badge on every queue so the sidebar doubles as a to-do list.
 *
 * Desktop: sticky left sidebar. Mobile: a "Menu" button opens the same list
 * as a full-height drawer that closes on navigation.
 */

import {
  ArrowUUpLeft,
  Bank,
  BookOpenText,
  ChartBar,
  ChatCircleText,
  Coins,
  Gear,
  Handshake,
  House,
  List,
  ListChecks,
  Megaphone,
  Package,
  Receipt,
  Scales,
  Seal,
  SquaresFour,
  Stack,
  Star,
  Storefront,
  Tag,
  Ticket,
  Truck,
  Users,
  Wallet,
  X,
} from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { AdminQueueCounts } from "@/lib/admin/nav-counts";
import { cn } from "@/lib/utils";

type Item = {
  href: string;
  label: string;
  Icon: typeof Package;
  badge?: keyof AdminQueueCounts;
  exact?: boolean;
};

const GROUPS: Array<{ label: string; items: Item[] }> = [
  {
    label: "Overview",
    items: [{ href: "/admin", label: "Dashboard", Icon: SquaresFour, exact: true }],
  },
  {
    label: "Commerce",
    items: [
      { href: "/admin/orders", label: "Orders", Icon: Receipt },
      { href: "/admin/payouts", label: "Seller payouts", Icon: Bank, badge: "payoutsReady" },
      { href: "/admin/refunds", label: "Refunds", Icon: ArrowUUpLeft, badge: "refundsOpen" },
      { href: "/admin/support", label: "Support", Icon: ChatCircleText, badge: "supportOpen" },
    ],
  },
  {
    label: "Catalogue",
    items: [
      { href: "/admin/products", label: "Products", Icon: Package },
      {
        href: "/admin/listings/review",
        label: "Review queue",
        Icon: ListChecks,
        badge: "listingsInReview",
      },
      { href: "/admin/gi-claims", label: "GI claims", Icon: Seal, badge: "giClaims" },
      { href: "/admin/categories", label: "Categories", Icon: Tag, badge: "taxonomyProposals" },
      { href: "/admin/category-requests", label: "Category demand", Icon: ChartBar },
      { href: "/admin/collections", label: "Collections", Icon: Stack },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/admin/sellers", label: "Sellers", Icon: Storefront, badge: "sellersToVerify" },
      { href: "/admin/users", label: "Users", Icon: Users },
      {
        href: "/admin/ambassadors",
        label: "Ambassadors",
        Icon: Handshake,
        badge: "ambassadorApplications",
      },
      { href: "/admin/first-hundred", label: "First Hundred", Icon: Star, badge: "foundingNew" },
    ],
  },
  {
    label: "Growth",
    items: [
      { href: "/admin/offers", label: "Offers & codes", Icon: Ticket },
      { href: "/admin/ads", label: "Seller ads", Icon: Megaphone, badge: "adRequests" },
      {
        href: "/admin/ambassadors/payouts",
        label: "Ambassador payouts",
        Icon: Wallet,
        badge: "ambassadorPayoutsDue",
      },
      { href: "/admin/homepage", label: "Homepage", Icon: House },
      { href: "/admin/seller-stories", label: "Stories", Icon: BookOpenText },
    ],
  },
  {
    label: "Settings",
    items: [
      { href: "/admin/settings", label: "Economics", Icon: Coins, exact: true },
      { href: "/admin/settings/shipping", label: "Shipping rates", Icon: Truck },
      { href: "/admin/tax", label: "Tax (GSTR-8)", Icon: Scales },
      { href: "/admin/system", label: "System", Icon: Gear },
    ],
  },
];

function isActive(pathname: string, item: Item): boolean {
  if (item.exact) return pathname === item.href;
  // The most specific item wins: /admin/ambassadors/payouts must not light
  // up "Ambassadors" too.
  const deeper = GROUPS.flatMap((g) => g.items).some(
    (other) =>
      other.href !== item.href &&
      other.href.startsWith(`${item.href}/`) &&
      (pathname === other.href || pathname.startsWith(`${other.href}/`)),
  );
  if (deeper) return false;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

function NavList({ counts, onNavigate }: { counts: AdminQueueCounts; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin sections" className="flex flex-col gap-5">
      {GROUPS.map((group) => (
        <div key={group.label}>
          <p className="text-label text-stone mb-1.5 px-3 uppercase tracking-[1.5px]">
            {group.label}
          </p>
          <ul className="flex flex-col gap-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item);
              const n = item.badge ? counts[item.badge] : null;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center gap-2.5 rounded-xs px-3 py-1.5 text-body-sm transition-colors",
                      active ? "bg-ink text-paper" : "text-ink hover:bg-bone-d",
                    )}
                  >
                    <item.Icon size={16} weight={active ? "fill" : "regular"} aria-hidden />
                    <span className="flex-1 truncate">{item.label}</span>
                    {typeof n === "number" && n > 0 && (
                      <span
                        className={cn(
                          "rounded-full px-1.5 text-[11px] font-medium tabular-nums",
                          active ? "bg-paper text-ink" : "bg-amber text-paper",
                        )}
                      >
                        {n > 99 ? "99+" : n}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function AdminNav({ counts }: { counts: AdminQueueCounts }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // Close the drawer whenever the route changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger
  useEffect(() => setOpen(false), [pathname]);

  const totalAttention = Object.values(counts).reduce<number>(
    (s, n) => s + (typeof n === "number" ? n : 0),
    0,
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="border-mist hidden w-60 shrink-0 border-e md:block">
        <div className="sticky top-0 max-h-screen overflow-y-auto px-3 py-6">
          <NavList counts={counts} />
        </div>
      </aside>

      {/* Mobile trigger + drawer */}
      <div className="border-mist bg-paper sticky top-0 z-30 border-b px-4 py-2 md:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-body-sm text-ink inline-flex min-h-10 items-center gap-2"
          aria-expanded={open}
          aria-controls="admin-mobile-nav"
        >
          <List size={18} aria-hidden /> Menu
          {totalAttention > 0 && (
            <span className="bg-amber text-paper rounded-full px-1.5 text-[11px] tabular-nums">
              {totalAttention > 99 ? "99+" : totalAttention}
            </span>
          )}
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close menu"
            className="bg-ink/40 absolute inset-0"
            onClick={() => setOpen(false)}
          />
          <div
            id="admin-mobile-nav"
            className="bg-paper absolute inset-y-0 start-0 w-72 overflow-y-auto p-4 shadow-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="text-label text-stone uppercase tracking-[2px]">Admin</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="text-stone hover:text-ink p-1"
              >
                <X size={18} />
              </button>
            </div>
            <NavList counts={counts} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
