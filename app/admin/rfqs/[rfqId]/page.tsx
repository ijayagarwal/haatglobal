import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { flagRfq, unflagRfq } from "@/lib/admin/rfq-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { b2bProfiles, rfqQuotes, rfqs, sellers } from "@/lib/db/schema";
import { formatCurrency, formatDate, formatNumber } from "@/lib/i18n/format";

export const metadata = {
  title: "RFQ — Admin",
  robots: { index: false, follow: false },
};

type Params = Promise<{ rfqId: string }>;

/**
 * /admin/rfqs/[rfqId] — Plan P6.C008.
 *
 * Full RFQ record + the matched seller cohort + admin flag/unflag
 * surface. Buyer identity is fully visible here (admin-only view);
 * the masked seller view stays in the seller's /seller/rfqs.
 */
export default async function AdminRfqDetailPage({ params }: { params: Params }) {
  const { rfqId } = await params;
  await requireAdmin(`/admin/rfqs/${rfqId}`);

  const [row] = await db
    .select({
      rfq: rfqs,
      buyerBusinessName: b2bProfiles.businessName,
      buyerCountry: b2bProfiles.country,
      buyerEmail: b2bProfiles.businessEmail,
    })
    .from(rfqs)
    .innerJoin(b2bProfiles, eq(b2bProfiles.id, rfqs.b2bProfileId))
    .where(eq(rfqs.id, rfqId))
    .limit(1);
  if (!row) notFound();

  const { rfq } = row;

  const quotes = await db
    .select({
      quote: rfqQuotes,
      sellerBusinessName: sellers.businessName,
      sellerCity: sellers.city,
    })
    .from(rfqQuotes)
    .innerJoin(sellers, eq(sellers.id, rfqQuotes.sellerId))
    .where(eq(rfqQuotes.rfqId, rfq.id))
    .orderBy(asc(rfqQuotes.createdAt));

  return (
    <div>
      <Link
        href="/admin/rfqs"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← All RFQs
      </Link>

      <header className="mb-6">
        <p className="text-label text-stone uppercase tracking-[2px]">RFQ</p>
        <h1 className="font-serif text-h1 mt-1">{rfq.categorySlug}</h1>
        <p className="text-body text-stone mt-2">
          From {row.buyerBusinessName} ({row.buyerCountry}) ·{" "}
          <span className="font-mono">{row.buyerEmail}</span> · opened {formatDate(rfq.createdAt)}
        </p>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="font-serif text-h3 mb-4">The ask</h2>
          <p className="text-body text-ink leading-relaxed whitespace-pre-line mb-4">{rfq.specs}</p>
          <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
            <Row label="Quantity" value={`${formatNumber(rfq.quantity)} units`} />
            <Row label="Quantity band" value={rfq.quantityBand} />
            <Row label="Destination" value={rfq.destinationCountry} />
            <Row
              label="Target unit price"
              value={
                rfq.targetUnitPriceUsdMinor != null
                  ? formatCurrency(rfq.targetUnitPriceUsdMinor, "USD", { fromMinor: true })
                  : "Open"
              }
            />
            <Row label="Deadline" value={rfq.deadline ? formatDate(rfq.deadline) : "Flexible"} />
            <Row label="Sample first?" value={rfq.sampleRequested ? "Yes" : "No"} />
            <Row label="Status" value={rfq.status} />
            <Row label="Closes" value={formatDate(rfq.closesAt)} />
          </dl>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-4">Quotes ({quotes.length})</h2>
          {quotes.length === 0 ? (
            <p className="text-body-sm text-stone">No quotes yet.</p>
          ) : (
            <ul className="divide-mist flex flex-col divide-y">
              {quotes.map((q) => (
                <li key={q.quote.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <p className="text-body text-ink">{q.sellerBusinessName ?? "Seller"}</p>
                      <p className="text-caption text-stone">
                        {q.sellerCity ?? "—"} · status {q.quote.status}
                      </p>
                    </div>
                    <p className="font-serif text-h4 tabular-nums">
                      {q.quote.unitPriceUsdMinor != null
                        ? formatCurrency(q.quote.unitPriceUsdMinor, "USD", { fromMinor: true })
                        : "—"}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Oversight</h2>
          {rfq.flaggedAt ? (
            <div className="border-madder/40 bg-madder/5 rounded-card border p-4">
              <p className="text-body-sm text-ink">
                <span className="text-label text-madder uppercase tracking-[1.5px]">Flagged</span> ·{" "}
                {formatDate(rfq.flaggedAt)}
              </p>
              {rfq.flaggedReason && (
                <p className="text-body-sm text-ink mt-2 whitespace-pre-line">
                  {rfq.flaggedReason}
                </p>
              )}
              <form action={unflagRfq} className="mt-3">
                <input type="hidden" name="rfqId" value={rfq.id} />
                <button
                  type="submit"
                  className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
                >
                  Clear flag
                </button>
              </form>
            </div>
          ) : (
            <>
              <p className="text-body-sm text-stone mb-4">
                Flag the RFQ when buyer behaviour looks off (tire-kicker pattern, unrealistic
                quantity, suspicious destination). Flagged RFQs hide from the buyer's outgoing list
                and the matcher silently skips further invites.
              </p>
              <form action={flagRfq} className="flex flex-col gap-3">
                <input type="hidden" name="rfqId" value={rfq.id} />
                <label className="block">
                  <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                    Reason (audit-logged)
                  </span>
                  <textarea
                    name="reason"
                    required
                    minLength={8}
                    maxLength={500}
                    rows={3}
                    placeholder="What signal triggered the flag?"
                    className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                  />
                </label>
                <button
                  type="submit"
                  className="border-madder text-madder text-body-sm hover:bg-madder hover:text-paper inline-flex items-center justify-center self-start rounded-card border px-4 py-2 font-medium transition-colors"
                >
                  Flag RFQ
                </button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body-sm text-ink mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
