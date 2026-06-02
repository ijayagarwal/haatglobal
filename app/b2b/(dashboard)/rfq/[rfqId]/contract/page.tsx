import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireB2BBuyer } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import {
  categories,
  rfqContractPayments,
  rfqContractSignatures,
  rfqContracts,
  rfqProductionMilestones,
  rfqs,
  sellers,
} from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { buildContractClauses } from "@/lib/rfq/contract-clauses";
import { signContractUrl } from "@/lib/rfq/contract-store";
import {
  MILESTONE_LABEL,
  MILESTONES,
  type Milestone,
  progressFraction,
} from "@/lib/rfq/milestone-progression";
import { PaymentsSection } from "./PaymentsSection";

export const metadata = {
  title: "Contract",
  robots: { index: false, follow: false },
};

/**
 * haat's holding-bank wire instructions surfaced to buyers on
 * ≥$10K contracts. Hardcoded for MVP — production sources from
 * lib/env and reads the live HDFC/Citibank intermediary block.
 */
const WIRE_INSTRUCTIONS = [
  "Beneficiary: haat Marketplace Pvt Ltd",
  "Bank: HDFC Bank, Mumbai (Fort branch)",
  "Account: 0007-83920-2914",
  "IFSC / SWIFT: HDFCINBB / HDFCINBBXXX",
  "Reference: include the contract ID in the wire memo",
];

/**
 * /b2b/rfq/[rfqId]/contract — Plan P5.C042.
 *
 * Buyer's read view of the accepted contract. Renders the
 * snapshotted terms + the typed buyer signature; if the PDF has
 * been rendered, surfaces a 5-minute signed download link.
 */
export default async function BuyerContractPage({
  params,
}: {
  params: Promise<{ rfqId: string }>;
}) {
  const { rfqId } = await params;
  const profile = await requireB2BBuyer(`/b2b/rfq/${rfqId}/contract`);

  const [rfq] = await db
    .select()
    .from(rfqs)
    .where(and(eq(rfqs.id, rfqId), eq(rfqs.userId, profile.id)))
    .limit(1);
  if (!rfq) notFound();

  const [contract] = await db
    .select()
    .from(rfqContracts)
    .where(eq(rfqContracts.rfqId, rfqId))
    .limit(1);
  if (!contract) notFound();

  const [seller] = await db
    .select({
      businessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
    })
    .from(sellers)
    .where(eq(sellers.id, contract.sellerId))
    .limit(1);

  const [category] = await db
    .select({ nameEn: categories.nameEn })
    .from(categories)
    .where(eq(categories.slug, rfq.categorySlug))
    .limit(1);

  const signatures = await db
    .select()
    .from(rfqContractSignatures)
    .where(eq(rfqContractSignatures.contractId, contract.id));
  const buyerSig = signatures.find((s) => s.party === "buyer");
  const sellerSig = signatures.find((s) => s.party === "seller");

  const payments = await db
    .select()
    .from(rfqContractPayments)
    .where(eq(rfqContractPayments.contractId, contract.id))
    .orderBy(asc(rfqContractPayments.percent));

  const milestones = await db
    .select()
    .from(rfqProductionMilestones)
    .where(eq(rfqProductionMilestones.contractId, contract.id))
    .orderBy(asc(rfqProductionMilestones.reachedAt));
  const reachedSet = new Set(milestones.map((m) => m.milestone as Milestone));
  const progress = progressFraction(milestones.map((m) => m.milestone as Milestone));

  const clauses = buildContractClauses({
    paymentTerms: contract.paymentTerms,
    totalUsdMinor: contract.totalUsdMinor,
    leadTimeDays: contract.leadTimeDays,
  });

  const pdfUrl = contract.pdfStoragePath ? await signContractUrl(contract.pdfStoragePath) : null;

  return (
    <main className="mx-auto max-w-[840px] px-6 py-10 md:px-8 md:py-14">
      <Link
        href={`/b2b/rfq/${rfqId}/quotes`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to quotes
      </Link>

      <header className="mb-8">
        <p className="text-label text-sage mb-2 uppercase tracking-[2px]">Contract</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {category?.nameEn ?? rfq.categorySlug}
        </h1>
        <p className="text-body text-stone mt-2">
          {buyerSig
            ? `Signed ${formatDate(buyerSig.signedAt)} between you and `
            : "Between you and "}
          {seller?.businessName ?? "the seller"}.
        </p>
      </header>

      <Card>
        <div className="grid grid-cols-2 gap-y-3 text-body-sm">
          <Row label="Quantity" value={`${contract.quantity.toLocaleString("en-US")} units`} />
          <Row label="Unit price" value={`$${(contract.unitPriceUsdMinor / 100).toFixed(2)}`} />
          <Row label="Total" value={`$${(contract.totalUsdMinor / 100).toFixed(2)}`} />
          <Row label="Lead time" value={`${contract.leadTimeDays} days`} />
          <Row label="Destination" value={rfq.destinationCountry} />
          <Row
            label="Payment terms"
            value={
              contract.paymentTerms.length > 0 ? contract.paymentTerms.join(" · ") : "As agreed"
            }
          />
        </div>

        {clauses.length > 0 && (
          <div className="border-mist mt-6 flex flex-col gap-4 border-t pt-6">
            {clauses.map((block) => (
              <div key={block.title}>
                <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
                  {block.title}
                </p>
                <p className="text-body-sm text-ink whitespace-pre-line leading-relaxed">
                  {block.body}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="border-mist mt-6 border-t pt-6">
          <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Buyer e-signature</p>
          {buyerSig ? (
            <>
              <p className="font-serif text-h4 italic">{buyerSig.signatureName}</p>
              <p className="text-caption text-stone mt-1">
                Signed {formatDate(buyerSig.signedAt)}
                {buyerSig.signatureIp && ` · IP ${buyerSig.signatureIp}`}
              </p>
            </>
          ) : (
            <p className="text-body-sm text-stone italic">No buyer signature on file.</p>
          )}
        </div>

        <div className="border-mist mt-4 border-t pt-6">
          <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
            Seller e-signature
          </p>
          {sellerSig ? (
            <>
              <p className="font-serif text-h4 italic">{sellerSig.signatureName}</p>
              <p className="text-caption text-stone mt-1">
                Signed {formatDate(sellerSig.signedAt)}
              </p>
            </>
          ) : (
            <p className="text-body-sm text-stone italic">
              Awaiting seller acknowledgement on their dashboard.
            </p>
          )}
        </div>

        {pdfUrl && (
          <div className="border-mist mt-6 flex flex-wrap gap-3 border-t pt-6">
            <a
              href={pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-ink text-paper text-body-sm hover:bg-ink/90 inline-flex items-center justify-center rounded-card px-4 py-2 font-medium transition-colors"
            >
              Download contract PDF
            </a>
            <p className="text-caption text-stone self-center">
              Signed link is valid for 5 minutes.
            </p>
          </div>
        )}
        {!pdfUrl && (
          <p className="text-caption text-stone mt-4">
            PDF is being prepared. Refresh in a moment to download.
          </p>
        )}
      </Card>

      <Card className="mt-6">
        <h2 className="font-serif text-h3 mb-4">Payment</h2>
        <PaymentsSection payments={payments} wireAccountLines={WIRE_INSTRUCTIONS} />
      </Card>

      <Card className="mt-6">
        <header className="mb-4 flex items-baseline justify-between">
          <h2 className="font-serif text-h3">Production</h2>
          <p className="text-caption text-stone">
            {milestones.length} of {MILESTONES.length} milestones · {Math.round(progress * 100)}%
          </p>
        </header>
        <div className="bg-mist mb-6 h-1 overflow-hidden rounded-full">
          <div
            className="bg-sage h-full transition-all"
            style={{ width: `${progress * 100}%` }}
            aria-hidden
          />
        </div>
        {milestones.length === 0 ? (
          <p className="text-body-sm text-stone">
            The seller posts updates here as production progresses — raw materials, QC, shipping,
            and customs.
          </p>
        ) : (
          <ol className="flex flex-col gap-3">
            {MILESTONES.map((m) => {
              const row = milestones.find((mr) => mr.milestone === m);
              const reached = reachedSet.has(m);
              return (
                <li
                  key={m}
                  className={`border-mist rounded-card border p-4 ${
                    reached ? "bg-bone-d/40" : "bg-paper"
                  }`}
                >
                  <div className="mb-1 flex items-baseline gap-2">
                    <span className={reached ? "text-sage" : "text-stone"}>
                      {reached ? "✓" : "○"}
                    </span>
                    <p className="font-serif text-h4">{MILESTONE_LABEL[m]}</p>
                    {row && (
                      <p className="text-caption text-stone ms-auto">{formatDate(row.reachedAt)}</p>
                    )}
                  </div>
                  {row?.sellerNote && (
                    <p className="text-body-sm text-ink/90 mt-2 whitespace-pre-line">
                      {row.sellerNote}
                    </p>
                  )}
                  {row && row.photos.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {row.photos.map((url) => (
                        <a
                          key={url}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="border-mist block h-16 w-16 overflow-hidden rounded-card border"
                        >
                          {/* biome-ignore lint/performance/noImgElement: external URL */}
                          <img
                            src={url}
                            alt=""
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                        </a>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body text-ink mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
