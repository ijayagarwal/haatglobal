"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/ambassador", label: "Overview", exact: true },
  { href: "/ambassador/share", label: "Share & earn" },
  { href: "/ambassador/resell", label: "Resell" },
  { href: "/ambassador/earnings", label: "Earnings" },
  { href: "/ambassador/payouts", label: "Payouts" },
];

export function StudioNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Ambassador studio"
      className="border-mist -mx-6 mb-8 overflow-x-auto border-b px-6 md:mx-0 md:px-0"
    >
      <ul className="flex gap-6">
        {TABS.map((tab) => {
          const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap border-b-2 text-body-sm transition-colors",
                  active ? "border-ink text-ink" : "text-stone hover:text-ink border-transparent",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
