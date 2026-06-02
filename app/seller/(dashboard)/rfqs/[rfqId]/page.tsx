import { and, eq, ne } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { maskB2BProfile } from "@/lib/b2b/masked-profile";
import { db } from "@/lib/db/client";
import { rfqQuotes } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { type Competitiveness, competitivenessOf } from "@/lib/rfq/competitiveness";
import { RFQ_PAYMENT_TERMS } from "@/lib/rfq/constants";
import { loadRfqForSeller } from "@/lib/rfq/seller-queries";
import { requireTradeSeller } from "@/lib/seller/require-trade";
import { QuoteForm, type QuoteFormDefaults } from "./QuoteForm";

export const metadata = {
  title: "RFQ detail",
  robots: { index: false, follow: false },
};

const PAYMENT_TERM_LABEL = new Map<string, string>(
  RFQ_PAYMENT_TERMS.map((t) => [t.value, t.label]),
);

/**
 * /seller/rfqs/[rfqId] — Plan P5.C032-034.
 *
 * Three slabs:
 *   • Buyer ask — full specs, materials, certifications, deadline,
 *     quantity, destination. The seller needs every detail to
 *     price honestly.
 *   • Buyer profile (masked per P5.C019) — handle, country,
 *     sourcing interests. Identity reveals only on quote-accept.
 *   • Quote form (or read-only view + competitiveness pill if
 *     already submitted).
 */
export default async function SellerRfqDetailPage({
  params,
}: {
  params: Promise<{ rfqId: string }>;
}) {
  const { rfqId } = await params;
  const { seller } = await requireTradeSeller(`/seller/rfqs/${rfqId}`);

  const detail = await loadRfqForSeller(rfqId, seller.id);
  if (!detail) {
    notFound();
  }
  const { rfq, quote, categoryLabel, buyer } = detail;
  const masked = maskB2BProfile({
    id: buyer.profileId,
    country: buyer.country,
    businessEmailVerifiedAt: buyer.businessEmailVerifiedAt,
    onboardingCompletedAt: buyer.onboardingCompletedAt,
    sourcingInterests: buyer.sourcingInterests,
  });

  // Peer quotes for the competitiveness pill.
  let competitiveness: Competitiveness | null = null;
  if (quote.status === "submitted" || quote.status === "countered") {
    const peers = await db
      .select({
        unitPriceUsdMinor: rfqQuotes.unitPriceUsdMinor,
        leadTimeDays: rfqQuotes.leadTimeDays,
        moq: rfqQuotes.moq,
      })
      .from(rfqQuotes)
      .where(
        and(
          eq(rfqQuotes.rfqId, rfqId),
          eq(rfqQuotes.status, "submitted"),
          ne(rfqQuotes.sellerId, seller.id),
        ),
      );
    competitiveness = competitivenessOf(
      {
        unitPriceUsdMinor: quote.unitPriceUsdMinor,
        leadTimeDays: quote.leadTimeDays,
        moq: quote.moq,
      },
      peers,
    );
  }

  const isClosed = rfq.status !== "open" || new Date(rfq.closesAt).getTime() <= Date.now();
  const canEdit = !isClosed && (quote.status === "invited" || quote.status === "submitted");

  const defaults: QuoteFormDefaults = {
    unitPriceUsd: quote.unitPriceUsdMinor != null ? (quote.unitPriceUsdMinor / 100).toString() : "",
    moq: quote.moq != null ? String(quote.moq) : "",
    leadTimeDays: quote.leadTimeDays != null ? String(quote.leadTimeDays) : "",
    validityDays: quote.validityDays != null ? String(quote.validityDays) : "30",
    paymentTerms: quote.paymentTerms ?? [],
    certificationsHeld: quote.certificationsHeld ?? [],
    notes: quote.notes ?? "",
    attachmentUrls: quote.attachmentUrls ?? [],
  };

  return (
    <div className="mx-auto max-w-[960px]">
      <Link
        href="/seller/rfqs"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to RFQs
      </Link>

      <header className="mb-8 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-label text-indigo mb-2 uppercase tracking-[2px]">haat trade · RFQ</p>
          <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
            {categoryLabel ?? rfq.categorySlug}
          </h1>
          <p className="text-body text-stone mt-2">
            {rfq.quantity.toLocaleString("en-US")} units · ships to {rfq.destinationCountry}
          </p>
        </div>
        <div className="text-end">
          <p className="text-label text-stone uppercase tracking-[1.5px]">
            {isClosed ? "Closed" : "Closes"}
          </p>
          <p className="font-mono text-body-sm text-ink mt-0.5">{formatDate(rfq.closesAt)}</p>
        </div>
      </header>

      <div className="flex flex-col gap-6">
        {/* Buyer ask */}
        <Card>
          <h2 className="font-serif text-h3 mb-4">The ask</h2>
          <p className="text-body text-ink/90 leading-relaxed whitespace-pre-line mb-4">
            {rfq.specs}
          </p>
          <dl className="grid grid-cols-2 gap-y-3 gap-x-6 text-body-sm md:grid-cols-3">
            <DlRow label="Quantity" value={`${rfq.quantity.toLocaleString("en-US")} units`} />
            <DlRow label="Quantity band" value={rfq.quantityBand} />
            <DlRow label="Destination" value={rfq.destinationCountry} />
            <DlRow
              label="Target unit price"
              value={
                rfq.targetUnitPriceUsdMinor != null
                  ? `$${(rfq.targetUnitPriceUsdMinor / 100).toFixed(2)}`
                  : "Open"
              }
            />
            <DlRow label="Deadline" value={rfq.deadline ? formatDate(rfq.deadline) : "Flexible"} />
            <DlRow label="Sample first?" value={rfq.sampleRequested ? "Yes" : "No"} />
          </dl>

          {rfq.materials.length > 0 && <ChipRow label="Materials" items={rfq.materials} />}
          {rfq.certifications.length > 0 && (
            <ChipRow label="Certifications required" items={rfq.certifications} />
          )}
          {rfq.paymentTerms.length > 0 && (
            <ChipRow
              label="Acceptable payment terms"
              items={rfq.paymentTerms.map((t) => PAYMENT_TERM_LABEL.get(t) ?? t)}
            />
          )}
        </Card>

        {/* Masked buyer profile */}
        <Card>
          <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-h3">Buyer</h2>
            <p className="text-caption text-stone">Identity reveals once you win the quote.</p>
          </header>
          <dl className="grid grid-cols-2 gap-y-3 gap-x-6 text-body-sm md:grid-cols-3">
            <DlRow label="Buyer handle" value={masked.handle} mono />
            <DlRow label="Country" value={masked.country} />
            <DlRow label="Sourcing band" value={masked.sourcing.typicalQuantityBand ?? "—"} />
            <DlRow label="Verified email" value={masked.verified ? "Yes" : "Pending"} />
            <DlRow
              label="Onboarding"
              value={masked.onboardingComplete ? "Complete" : "In progress"}
            />
          </dl>
          {masked.sourcing.categories.length > 0 && (
            <ChipRow label="Sources" items={masked.sourcing.categories} />
          )}
          {masked.sourcing.targetMarkets.length > 0 && (
            <ChipRow label="Sells into" items={masked.sourcing.targetMarkets} />
          )}
        </Card>

        {/* Quote form / readonly */}
        <Card>
          <header className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-serif text-h3">Your quote</h2>
              {quote.submittedAt && (
                <p className="text-caption text-stone mt-0.5">
                  Submitted {formatDate(quote.submittedAt)}
                </p>
              )}
            </div>
            {competitiveness && (
              <span
                className={`text-body-sm rounded-full px-3 py-1 font-medium ${
                  competitiveness.topPct <= 30
                    ? "bg-sage text-paper"
                    : competitiveness.topPct <= 50
                      ? "bg-amber/20 text-amber border border-amber/40"
                      : "bg-madder/15 text-madder border border-madder/40"
                }`}
              >
                {competitiveness.label}
              </span>
            )}
          </header>

          {canEdit ? (
            <QuoteForm
              rfqId={rfq.id}
              requiredCertifications={rfq.certifications}
              defaults={defaults}
              isResubmit={quote.status === "submitted"}
            />
          ) : (
            <p className="text-body-sm text-stone">
              {quote.status === "accepted"
                ? "Buyer accepted your quote — contract flow is in the next stretch."
                : quote.status === "declined" || quote.status === "expired"
                  ? "This RFQ is closed."
                  : "You withdrew this quote."}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

function DlRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className={`text-body-sm text-ink mt-0.5 ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}

function ChipRow({ label, items }: { label: string; items: string[] }) {
  return (
    <div className="mt-4">
      <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">{label}</p>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li
            key={item}
            className="bg-bone text-body-sm text-ink border-mist rounded-full border px-3 py-1"
          >
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
