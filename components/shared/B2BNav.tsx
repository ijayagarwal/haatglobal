"use client";

/**
 * B2BNav — the procurement portal header.
 *
 * Design System v2 §11: business-grade, indigo-accented (vs madder elsewhere),
 * RFQ-focused. A thin indigo brand strip sits above a bone nav bar so the B2B
 * surface reads as "haat trade" without abandoning the shared design system.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand/Wordmark";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/b2b/rfq/new", label: "Request a quote" },
  { href: "/b2b/rfqs", label: "My RFQs" },
  { href: "/b2b/samples", label: "Samples" },
];

export function B2BNav() {
  const pathname = usePathname();
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40">
      {/* Indigo brand strip */}
      <div className="bg-indigo text-paper">
        <div className="mx-auto flex max-w-[1280px] items-center gap-2 px-6 py-1.5 md:px-8">
          <span className="font-serif text-[13px] tracking-[0.3px]">haat trade</span>
          <span className="text-paper/50 text-[12px]">· for business buyers</span>
        </div>
      </div>

      {/* Main bar */}
      <nav className="bg-bone border-mist border-b">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center justify-between px-6 md:px-8">
          <div className="flex items-center gap-8">
            <Link href="/b2b" aria-label="haat business home">
              <Wordmark variant="full" size={24} />
            </Link>
            <ul className="hidden items-center gap-6 md:flex">
              {LINKS.map(({ href, label }) => (
                <li key={href}>
                  <Link
                    href={href}
                    className={cn(
                      "text-body-sm transition-colors",
                      isActive(href) ? "text-indigo" : "text-stone hover:text-indigo",
                    )}
                  >
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/" className="text-body-sm text-stone hover:text-ink hidden md:inline">
              Shop retail
            </Link>
            <Link
              href="/account"
              className="text-body-sm text-ink underline-offset-4 hover:underline"
            >
              Account
            </Link>
          </div>
        </div>
      </nav>
    </header>
  );
}
