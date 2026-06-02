import { isNull } from "drizzle-orm";
import Link from "next/link";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories } from "@/lib/db/schema";
import { RfqForm } from "./RfqForm";

export const metadata = {
  title: "Request a quote",
  robots: { index: false, follow: false },
};

/**
 * /b2b/rfq/new — Plan P5.C021.
 *
 * Single-column, max-720px, four-section form. Sections render
 * in order but the form is one submit (no per-section
 * save-and-continue) because every field is needed before the
 * matcher can hand it to sellers.
 */
export default async function NewRfqPage() {
  await requireB2BBuyer("/b2b/rfq/new");

  const categoryRows = await db
    .select({ slug: categories.slug, nameEn: categories.nameEn })
    .from(categories)
    .where(isNull(categories.parentId))
    .limit(50);

  // Fallback to all categories if the curated taxonomy hasn't seeded
  // a parent_id=null root set yet.
  const allRows =
    categoryRows.length > 0
      ? categoryRows
      : await db.select({ slug: categories.slug, nameEn: categories.nameEn }).from(categories);

  return (
    <main className="mx-auto max-w-[720px] px-6 py-12 md:px-8 md:py-16">
      <Link
        href="/b2b/dashboard"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to dashboard
      </Link>

      <header className="mb-10">
        <p className="text-label text-indigo mb-3 uppercase tracking-[2px]">haat trade</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Request a quote
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          Four sections, one submit. We send it to the top-10 trade-tier sellers who match — quotes
          typically arrive within 48 hours.
        </p>
      </header>

      <RfqForm categories={allRows.map((c) => ({ slug: c.slug, label: c.nameEn }))} />
    </main>
  );
}
