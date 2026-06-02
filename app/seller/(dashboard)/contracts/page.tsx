import { and, desc, eq, inArray } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { db } from "@/lib/db/client";
import {
  b2bProfiles,
  categories,
  rfqContractSignatures,
  rfqContracts,
  rfqProductionMilestones,
  rfqs,
} from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { MILESTONES, type Milestone, nextMilestone } from "@/lib/rfq/milestone-progression";
import { requireTradeSeller } from "@/lib/seller/require-trade";

export const metadata = { title: "Contracts" };

/**
 * /seller/contracts — Plan P5.C053.
 *
 * Lists every accepted RFQ contract this seller has. Each row
 * carries:
 *   • category headline + buyer's business name
 *   • the next milestone the seller owes the buyer
 *   • signature status (signed yet?)
 *
 * Trade-tier only — verified-tier sellers don't receive RFQs and
 * so never accumulate contracts.
 */
export default async function SellerContractsPage() {
  const { seller } = await requireTradeSeller("/seller/contracts");

  const contracts = await db
    .select({
      contractId: rfqContracts.id,
      rfqId: rfqContracts.rfqId,
      createdAt: rfqContracts.createdAt,
      categoryLabel: categories.nameEn,
      categorySlug: rfqs.categorySlug,
      quantity: rfqContracts.quantity,
      totalUsdMinor: rfqContracts.totalUsdMinor,
      buyerCountry: b2bProfiles.country,
      buyerBusinessName: b2bProfiles.businessName,
    })
    .from(rfqContracts)
    .innerJoin(rfqs, eq(rfqs.id, rfqContracts.rfqId))
    .innerJoin(b2bProfiles, eq(b2bProfiles.id, rfqContracts.b2bProfileId))
    .leftJoin(categories, eq(categories.slug, rfqs.categorySlug))
    .where(eq(rfqContracts.sellerId, seller.id))
    .orderBy(desc(rfqContracts.createdAt));

  const ids = contracts.map((c) => c.contractId);
  const milestonesByContract = new Map<string, Milestone[]>();
  if (ids.length > 0) {
    const rows = await db
      .select({
        contractId: rfqProductionMilestones.contractId,
        milestone: rfqProductionMilestones.milestone,
      })
      .from(rfqProductionMilestones)
      .where(inArray(rfqProductionMilestones.contractId, ids));
    for (const row of rows) {
      const list = milestonesByContract.get(row.contractId) ?? [];
      list.push(row.milestone as Milestone);
      milestonesByContract.set(row.contractId, list);
    }
  }

  const signedByContract = new Set(
    ids.length > 0
      ? (
          await db
            .select({ contractId: rfqContractSignatures.contractId })
            .from(rfqContractSignatures)
            .where(
              and(
                inArray(rfqContractSignatures.contractId, ids),
                eq(rfqContractSignatures.party, "seller"),
              ),
            )
        ).map((r) => r.contractId)
      : [],
  );

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-h1 mb-1">Contracts</h1>
        <p className="text-body text-stone max-w-prose">
          Accepted RFQ deals. Sign each one + keep buyers posted with milestone updates as
          production moves.
        </p>
      </header>

      {contracts.length === 0 ? (
        <Card>
          <EmptyState
            title="No accepted RFQ contracts yet."
            description="When a buyer accepts your quote on /seller/rfqs, the deal lands here as a signable contract."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {contracts.map((c) => {
              const reached = milestonesByContract.get(c.contractId) ?? [];
              const next = nextMilestone(reached);
              const signed = signedByContract.has(c.contractId);
              return (
                <li key={c.contractId}>
                  <Link
                    href={`/seller/contracts/${c.contractId}`}
                    className="hover:bg-bone/40 flex flex-col gap-3 p-5 md:flex-row md:items-baseline md:justify-between md:gap-6"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-baseline gap-2">
                        <h2 className="font-serif text-h4">{c.categoryLabel ?? c.categorySlug}</h2>
                        {!signed && (
                          <span className="bg-amber/15 text-amber border-amber/40 text-caption rounded-full border px-2 py-0.5">
                            Unsigned
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-stone">
                        {c.buyerBusinessName} · {c.buyerCountry} ·{" "}
                        {c.quantity.toLocaleString("en-US")} units · $
                        {(c.totalUsdMinor / 100).toFixed(2)}
                      </p>
                      <p className="text-caption text-stone mt-1">
                        Awarded {formatDate(c.createdAt)} · {reached.length}/{MILESTONES.length}{" "}
                        milestones
                      </p>
                    </div>
                    <div className="text-start md:text-end">
                      <p className="text-label text-stone uppercase tracking-[1.5px]">Next up</p>
                      <p className="text-body-sm text-ink mt-0.5 font-medium">
                        {next ? labelOf(next) : "Delivered"}
                      </p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}

function labelOf(m: Milestone): string {
  const map: Record<Milestone, string> = {
    raw_materials: "Raw materials",
    in_production: "In production",
    qc: "QC pass",
    shipped: "Shipped",
    customs: "Customs",
    delivered: "Delivered",
  };
  return map[m];
}
