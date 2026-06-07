import Link from "next/link";
import type { ReactNode } from "react";
import { siteInfo } from "@/lib/site-info";

/**
 * Shared frame for every page under /legal — narrow editorial column on bone,
 * a single "draft" notice at the top so readers know this is not yet final,
 * and a footer band linking siblings (Terms / Privacy / Returns / Cookies).
 *
 * Long-form copy lives directly in each page until a real legal review.
 * Per the brand voice: editorial, restrained, plain English. No i18n keys on
 * the long-form bodies yet — those re-write under counsel review anyway.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  const links = [
    { href: "/legal/terms", label: "Terms" },
    { href: "/legal/privacy", label: "Privacy" },
    { href: "/legal/returns", label: "Returns" },
    { href: "/legal/cookies", label: "Cookies" },
    { href: "/legal/seller-agreement", label: "Seller agreement" },
  ];

  return (
    <article className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <div
        role="note"
        className="border-amber/50 bg-amber-l/40 text-ink mb-12 rounded-[4px] border px-5 py-4 text-body-sm"
      >
        <p className="font-semibold uppercase tracking-[1.5px] text-caption mb-1">
          Draft — under legal review
        </p>
        <p>
          This page is a working draft, last touched on {siteInfo.legalDraftedOn}. The final version
          will be reviewed by counsel before any public launch. If you have a question in the
          meantime, write to{" "}
          <a className="text-madder underline underline-offset-2" href={`mailto:${siteInfo.email}`}>
            {siteInfo.email}
          </a>
          .
        </p>
      </div>

      <div className="legal-prose">{children}</div>

      <nav
        aria-label="Other legal pages"
        className="border-mist text-body-sm text-stone mt-16 flex flex-wrap gap-x-6 gap-y-2 border-t pt-8"
      >
        {links.map((l) => (
          <Link key={l.href} href={l.href} className="hover:text-ink transition-colors">
            {l.label}
          </Link>
        ))}
      </nav>
    </article>
  );
}
