import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { db } from "@/lib/db/client";
import {
  b2bProfiles,
  categories,
  rfqContractPayments,
  rfqContractSignatures,
  rfqContracts,
  rfqProductionMilestones,
  rfqs,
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
import { requireTradeSeller } from "@/lib/seller/require-trade";
import { MilestoneForm } from "./MilestoneForm";
import { SellerPaymentsSection } from "./SellerPaymentsSection";
import { SellerSignContractForm } from "./SellerSignContractForm";

export const metadata = {
  title: "Contract detail",
  robots: { index: false, follow: false },
};

/**
 * /seller/contracts/[contractId] — Plan P5.C053-054.
 *
 * Full contract surface for the seller. Three slabs:
 *   • Snapshotted deal terms + payment-mechanics clauses
 *   • Signature block — sign here if not already done
 *   • Production timeline + post-next-milestone form
 *
 * Cross-tenant guard: contract.sellerId must match the requesting
 * seller's id, otherwise 404.
 */
export default async function SellerContractDetailPage({
  params,
}: {
  params: Promise<{ contractId: string }>;
}) {
  const { contractId } = await params;
  const { seller } = await requireTradeSeller(`/seller/contracts/${contractId}`);

  const [contract] = await db
    .select()
    .from(rfqContracts)
    .where(eq(rfqContracts.id, contractId))
    .limit(1);
  if (!contract) notFound();
  if (contract.sellerId !== seller.id) notFound();

  const [rfq] = await db
    .select({
      id: rfqs.id,
      categorySlug: rfqs.categorySlug,
      specs: rfqs.specs,
      destinationCountry: rfqs.destinationCountry,
    })
    .from(rfqs)
    .where(eq(rfqs.id, contract.rfqId))
    .limit(1);
  if (!rfq) notFound();

  const [buyer] = await db
    .select({
      businessName: b2bProfiles.businessName,
      country: b2bProfiles.country,
    })
    .from(b2bProfiles)
    .where(eq(b2bProfiles.id, contract.b2bProfileId))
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
  const reached = milestones.map((m) => m.milestone as Milestone);
  const progress = progressFraction(reached);

  const clauses = buildContractClauses({
    paymentTerms: contract.paymentTerms,
    totalUsdMinor: contract.totalUsdMinor,
    leadTimeDays: contract.leadTimeDays,
  });

  const pdfUrl = contract.pdfStoragePath ? await signContractUrl(contract.pdfStoragePath) : null;

  return (
    <div className="mx-auto max-w-[960px]">
      <Link
        href="/seller/contracts"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to contracts
      </Link>

      <header className="mb-8">
        <p className="text-label text-indigo mb-2 uppercase tracking-[2px]">
          haat trade · contract
        </p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {category?.nameEn ?? rfq.categorySlug}
        </h1>
        <p className="text-body text-stone mt-2">
          With {buyer?.businessName ?? "the buyer"} · {buyer?.country ?? "—"} ·{" "}
          {contract.quantity.toLocaleString("en-US")} units at $
          {(contract.unitPriceUsdMinor / 100).toFixed(2)}
        </p>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="font-serif text-h3 mb-4">Deal terms</h2>
          <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
            <Row label="Quantity" value={`${contract.quantity.toLocaleString("en-US")} units`} />
            <Row label="Unit price" value={`$${(contract.unitPriceUsdMinor / 100).toFixed(2)}`} />
            <Row label="Total" value={`$${(contract.totalUsdMinor / 100).toFixed(2)}`} />
            <Row label="Lead time" value={`${contract.leadTimeDays} days`} />
            <Row label="Ships to" value={rfq.destinationCountry} />
            <Row
              label="Payment terms"
              value={
                contract.paymentTerms.length > 0 ? contract.paymentTerms.join(" · ") : "As agreed"
              }
            />
          </dl>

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
                Signed link valid for 5 minutes.
              </p>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-4">Signatures</h2>
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">Buyer</p>
              {buyerSig ? (
                <>
                  <p className="font-serif text-h4 italic">{buyerSig.signatureName}</p>
                  <p className="text-caption text-stone mt-1">
                    Signed {formatDate(buyerSig.signedAt)}
                  </p>
                </>
              ) : (
                <p className="text-body-sm text-stone italic">Awaiting buyer.</p>
              )}
            </div>
            <div>
              <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">You</p>
              {sellerSig ? (
                <>
                  <p className="font-serif text-h4 italic">{sellerSig.signatureName}</p>
                  <p className="text-caption text-stone mt-1">
                    Signed {formatDate(sellerSig.signedAt)}
                  </p>
                </>
              ) : (
                <SellerSignContractForm contractId={contract.id} />
              )}
            </div>
          </div>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-4">Payment</h2>
          <SellerPaymentsSection payments={payments} />
        </Card>

        <Card>
          <header className="mb-4 flex items-baseline justify-between">
            <h2 className="font-serif text-h3">Production</h2>
            <p className="text-caption text-stone">
              {reached.length} of {MILESTONES.length} milestones · {Math.round(progress * 100)}%
            </p>
          </header>

          <div className="bg-mist mb-6 h-1 overflow-hidden rounded-full">
            <div
              className="bg-sage h-full transition-all"
              style={{ width: `${progress * 100}%` }}
              aria-hidden
            />
          </div>

          <ol className="flex flex-col gap-3">
            {MILESTONES.map((m) => {
              const row = milestones.find((mr) => mr.milestone === m);
              const reached_ = reachedSet.has(m);
              return (
                <li
                  key={m}
                  className={`border-mist rounded-card border p-4 ${
                    reached_ ? "bg-bone-d/40" : "bg-paper"
                  }`}
                >
                  <div className="mb-1 flex items-baseline gap-2">
                    <span className={reached_ ? "text-sage" : "text-stone"}>
                      {reached_ ? "✓" : "○"}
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

          {!reachedSet.has("delivered") && (
            <div className="border-mist mt-6 border-t pt-6">
              <h3 className="font-serif text-h4 mb-3">Post a milestone</h3>
              <MilestoneForm contractId={contract.id} alreadyReached={reached} />
            </div>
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
