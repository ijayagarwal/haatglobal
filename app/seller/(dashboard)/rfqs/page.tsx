import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { listInvitedRfqsForSeller, type SellerRfqRow } from "@/lib/rfq/seller-queries";
import { requireTradeSeller } from "@/lib/seller/require-trade";

export const metadata = { title: "RFQs" };

/**
 * /seller/rfqs — Plan P5.C031.
 *
 * Incoming RFQ list for trade-tier sellers. The matcher (P5.C027)
 * inserted one row per (rfq, seller) at status='invited'; we render
 * those here with deadline countdowns + quote state.
 *
 * Layout: status counters strip at top + a single table of all
 * RFQs (newest deadline-first). Filtering by status moves to chips
 * in the next stretch — for MVP, sellers want to see everything in
 * one place.
 */
export default async function SellerRfqsPage() {
  const { seller } = await requireTradeSeller("/seller/rfqs");

  const rows = await listInvitedRfqsForSeller(seller.id);
  const open = rows.filter((r) => r.rfqStatus === "open");
  const awaiting = open.filter((r) => r.quoteStatus === "invited");
  const submitted = open.filter((r) => r.quoteStatus === "submitted");
  const accepted = rows.filter((r) => r.quoteStatus === "accepted");

  return (
    <div>
      <header className="mb-8 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-h1 mb-1">RFQs</h1>
          <p className="text-body text-stone max-w-prose">
            Buyer requests our matcher routed your way. Quotes inside the 48-hour window have the
            best win rates — most accepted quotes arrive within 24 hours of invite.
          </p>
        </div>
      </header>

      <ul className="border-mist bg-paper mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-card border md:grid-cols-3">
        <li className="bg-paper p-4">
          <p className="text-label text-stone uppercase tracking-[1.5px]">Awaiting your quote</p>
          <p className="font-serif text-h3 mt-1">{awaiting.length}</p>
        </li>
        <li className="bg-paper p-4">
          <p className="text-label text-stone uppercase tracking-[1.5px]">Submitted</p>
          <p className="font-serif text-h3 mt-1">{submitted.length}</p>
        </li>
        <li className="bg-paper p-4">
          <p className="text-label text-stone uppercase tracking-[1.5px]">Won</p>
          <p className="font-serif text-h3 mt-1">{accepted.length}</p>
        </li>
      </ul>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No RFQs yet."
            description="Our matcher routes buyer requests to trade-tier sellers whose catalogue + ships-to footprint match. The more published listings you carry, the more requests you'll see."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {rows.map((r) => (
              <RfqRow key={r.quoteId} row={r} />
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function RfqRow({ row }: { row: SellerRfqRow }) {
  return (
    <li>
      <Link
        href={`/seller/rfqs/${row.rfqId}`}
        className="hover:bg-bone/40 flex flex-col gap-3 p-5 md:flex-row md:items-baseline md:justify-between md:gap-6"
      >
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-baseline gap-2">
            <h2 className="font-serif text-h4">{row.categoryLabel ?? row.categorySlug}</h2>
            <QuoteStatusPill status={row.quoteStatus} />
          </div>
          <p className="text-body-sm text-ink/80 line-clamp-2 leading-relaxed">
            {row.specsExcerpt}
          </p>
          <p className="text-caption text-stone mt-2">
            {row.quantity.toLocaleString("en-US")} units · ships to {row.destinationCountry} · buyer
            based in {row.buyerCountry}
          </p>
        </div>
        <div className="text-start md:text-end">
          <p className="text-label text-stone uppercase tracking-[1.5px]">
            {row.rfqStatus === "open" ? "Closes" : "Closed"}
          </p>
          <p className="font-mono text-body-sm text-ink mt-0.5">
            {countdownLabel(row.closesAt, row.rfqStatus)}
          </p>
        </div>
      </Link>
    </li>
  );
}

const STATUS_PILL: Record<SellerRfqRow["quoteStatus"], { label: string; classes: string }> = {
  invited: { label: "Invited", classes: "bg-bone text-ink border border-mist" },
  submitted: { label: "Submitted", classes: "bg-sage/10 text-sage border border-sage/30" },
  countered: { label: "Countered", classes: "bg-amber/10 text-amber border border-amber/30" },
  accepted: { label: "Accepted", classes: "bg-indigo text-paper" },
  declined: { label: "Declined", classes: "bg-mist/40 text-stone" },
  withdrawn: { label: "Withdrawn", classes: "bg-mist/40 text-stone" },
  expired: { label: "Expired", classes: "bg-mist/40 text-stone" },
};

function QuoteStatusPill({ status }: { status: SellerRfqRow["quoteStatus"] }) {
  const { label, classes } = STATUS_PILL[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}

function countdownLabel(closesAt: Date, rfqStatus: SellerRfqRow["rfqStatus"]): string {
  if (rfqStatus !== "open") return "Window closed";
  const ms = new Date(closesAt).getTime() - Date.now();
  if (ms <= 0) return "Closed";
  const hours = Math.floor(ms / (60 * 60 * 1000));
  if (hours < 1) {
    const mins = Math.max(1, Math.floor(ms / (60 * 1000)));
    return `${mins} min left`;
  }
  if (hours < 24) return `${hours}h left`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h left`;
}
