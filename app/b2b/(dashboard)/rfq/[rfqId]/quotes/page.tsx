import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { loadRfqWithQuotesForBuyer } from "@/lib/rfq/buyer-queries";
import type { ComparisonContext } from "@/lib/rfq/quote-comparison";
import { QuoteComparisonView } from "./QuoteComparisonView";

export const metadata = {
  title: "Compare quotes",
  robots: { index: false, follow: false },
};

/**
 * /b2b/rfq/[rfqId]/quotes — Plan P5.C036-039.
 *
 * Side-by-side card grid of every submitted quote on the RFQ.
 * Filter chips + sort dropdown drive the rendered cohort; the
 * AI's top pick gets the indigo "Best match" ribbon.
 *
 * Cross-tenant guard lives in loadRfqWithQuotesForBuyer — the
 * RFQ must belong to the requesting buyer or we 404.
 */
export default async function BuyerQuoteComparisonPage({
  params,
}: {
  params: Promise<{ rfqId: string }>;
}) {
  const { rfqId } = await params;
  const profile = await requireB2BBuyer(`/b2b/rfq/${rfqId}/quotes`);

  const [b2b] = await db
    .select({ id: b2bProfiles.id })
    .from(b2bProfiles)
    .where(eq(b2bProfiles.userId, profile.id))
    .limit(1);
  if (!b2b) notFound();

  const detail = await loadRfqWithQuotesForBuyer(rfqId, profile.id);
  if (!detail) notFound();

  const { rfq, categoryLabel, quotes } = detail;
  const ctx: ComparisonContext = {
    requiredCertifications: rfq.certifications,
    targetUnitPriceUsdMinor: rfq.targetUnitPriceUsdMinor,
  };

  const closed = rfq.status !== "open" || new Date(rfq.closesAt).getTime() <= Date.now();

  return (
    <main className="mx-auto max-w-[1280px] px-6 py-10 md:px-8 md:py-14">
      <Link
        href="/b2b/dashboard"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to dashboard
      </Link>

      <header className="mb-8">
        <p className="text-label text-indigo mb-2 uppercase tracking-[2px]">haat trade · quotes</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {categoryLabel ?? rfq.categorySlug}
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          {quotes.length} {quotes.length === 1 ? "quote" : "quotes"} on{" "}
          {rfq.quantity.toLocaleString("en-US")} units to {rfq.destinationCountry}.{" "}
          {closed
            ? `Window closed ${formatDate(rfq.closesAt)}.`
            : `Window closes ${formatDate(rfq.closesAt)} — sellers can still submit.`}
        </p>
      </header>

      <QuoteComparisonView quotes={quotes} ctx={ctx} rfqId={rfqId} />
    </main>
  );
}
