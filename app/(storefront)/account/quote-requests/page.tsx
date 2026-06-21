import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { type BuyerQuoteRequestRow, listQuoteRequestsForBuyer } from "@/lib/quote-requests/queries";

export const metadata = { title: "Your quote requests" };

/**
 * /account/quote-requests — the buyer's bulk RFQ history + seller replies.
 *
 * No contact details anywhere: the seller's reply (price / lead time / note)
 * lands here and by email. Open requests show "awaiting reply".
 */
export default async function BuyerQuoteRequestsPage() {
  const profile = await requireUser("/account/quote-requests");
  const rows = await listQuoteRequestsForBuyer(profile.id);

  if (rows.length === 0) {
    return (
      <section className="border-mist rounded-card border bg-paper px-8 py-16 text-center">
        <h2 className="font-serif text-h3 mb-3">No quote requests yet.</h2>
        <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
          On listings that accept bulk orders, use “Request a bulk quote” to ask the seller for a
          price on a larger quantity. Their reply lands here.
        </p>
        <Link href="/c" className="text-ink text-body-sm underline underline-offset-4">
          Browse categories
        </Link>
      </section>
    );
  }

  return (
    <div>
      <header className="mb-6">
        <h2 className="font-serif text-h2 text-ink leading-tight">Quote requests</h2>
        <p className="text-body-sm text-stone mt-1">
          Bulk price requests you've sent, and the sellers' replies.
        </p>
      </header>

      <ul className="flex flex-col gap-4">
        {rows.map((r) => (
          <QuoteCard key={r.id} row={r} />
        ))}
      </ul>
    </div>
  );
}

function QuoteCard({ row }: { row: BuyerQuoteRequestRow }) {
  return (
    <li className="border-mist bg-paper rounded-card border p-5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="font-serif text-h4 text-ink">
          {row.productSlug ? (
            <Link
              href={`/products/${row.productSlug}`}
              className="hover:text-madder underline-offset-4 hover:underline"
            >
              {row.productTitle}
            </Link>
          ) : (
            row.productTitle
          )}
        </h3>
        <StatusPill status={row.status} />
      </div>
      <p className="text-caption text-stone">
        {row.quantity.toLocaleString("en-US")} units · {row.sellerName ?? "Seller"} ·{" "}
        {formatDate(row.createdAt)}
      </p>

      {row.note && (
        <p className="text-body-sm text-stone mt-3">
          <span className="text-stone/70">Your note: </span>
          {row.note}
        </p>
      )}

      {row.status === "responded" && (
        <div className="border-sage/30 bg-sage/5 mt-4 rounded-card border p-3">
          <p className="text-caption text-stone uppercase tracking-[1.5px] mb-1">Seller's quote</p>
          <p className="text-body text-ink">
            {row.sellerQuotedUnitPriceInr != null
              ? `${formatCurrency(row.sellerQuotedUnitPriceInr, "INR", { fromMinor: true })} / unit`
              : "See note below"}
            {row.sellerLeadTimeDays != null && ` · ${row.sellerLeadTimeDays}-day lead time`}
          </p>
          {row.sellerResponseNote && (
            <p className="text-body-sm text-ink mt-1 whitespace-pre-line">
              {row.sellerResponseNote}
            </p>
          )}
        </div>
      )}

      {row.status === "declined" && (
        <div className="border-mist bg-bone-d/40 mt-4 rounded-card border p-3">
          <p className="text-body-sm text-ink">
            The seller can't take a bulk order on this right now.
            {row.sellerResponseNote && (
              <span className="text-stone block whitespace-pre-line">{row.sellerResponseNote}</span>
            )}
          </p>
        </div>
      )}
    </li>
  );
}

function StatusPill({ status }: { status: BuyerQuoteRequestRow["status"] }) {
  const map: Record<BuyerQuoteRequestRow["status"], { label: string; classes: string }> = {
    open: { label: "Awaiting reply", classes: "bg-bone text-ink border border-mist" },
    responded: { label: "Quote received", classes: "bg-sage/10 text-sage border border-sage/30" },
    declined: { label: "Declined", classes: "bg-mist/40 text-stone" },
  };
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
