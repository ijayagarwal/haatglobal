import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { declineQuoteRequest, respondToQuoteRequest } from "@/lib/quote-requests/actions";
import {
  listQuoteRequestsForSeller,
  type SellerQuoteRequestRow,
} from "@/lib/quote-requests/queries";
import { getSellerByUserId } from "@/lib/seller/onboarding";

export const metadata = { title: "Bulk quote requests" };

/**
 * /seller/rfqs — per-product bulk quote requests.
 *
 * Buyers ask for a price on listings the seller opted into RFQ for. The
 * seller replies (unit price + lead time + note) or declines, inline. haat
 * relays the reply to the buyer's account + email — no contact details are
 * exchanged. Replaces the old matching-engine B2B inbox.
 */
export default async function SellerRfqsPage() {
  const profile = await requireSeller("/seller/rfqs");
  const seller = await getSellerByUserId(profile.id);
  const rows = seller ? await listQuoteRequestsForSeller(seller.id) : [];

  const open = rows.filter((r) => r.status === "open");
  const responded = rows.filter((r) => r.status === "responded");

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-h1 mb-1">Bulk quote requests</h1>
        <p className="text-body text-stone max-w-prose">
          Buyers asking for a price on larger quantities of listings you opened to bulk orders.
          Reply with a unit price + lead time, or decline — we relay it to the buyer. Turn this on
          per listing under <span className="text-ink">Bulk orders</span> in the listing editor.
        </p>
      </header>

      <ul className="border-mist bg-paper mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-card border md:grid-cols-3">
        <li className="bg-paper p-4">
          <p className="text-label text-stone uppercase tracking-[1.5px]">Awaiting reply</p>
          <p className="font-serif text-h3 mt-1">{open.length}</p>
        </li>
        <li className="bg-paper p-4">
          <p className="text-label text-stone uppercase tracking-[1.5px]">Responded</p>
          <p className="font-serif text-h3 mt-1">{responded.length}</p>
        </li>
        <li className="bg-paper p-4">
          <p className="text-label text-stone uppercase tracking-[1.5px]">Total</p>
          <p className="font-serif text-h3 mt-1">{rows.length}</p>
        </li>
      </ul>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No bulk requests yet."
            description="When a buyer asks for a bulk quote on a listing you've opened to RFQ, it lands here. Enable it per listing under 'Bulk orders'."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <QuoteRow key={r.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}

function QuoteRow({ row }: { row: SellerQuoteRequestRow }) {
  const isOpen = row.status === "open";
  return (
    <li className="border-mist bg-paper rounded-card border p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-serif text-h4 text-ink">
            {row.productSlug ? (
              <Link
                href={`/products/${row.productSlug}`}
                className="hover:text-madder underline-offset-4 hover:underline"
                target="_blank"
                rel="noreferrer"
              >
                {row.productTitle}
              </Link>
            ) : (
              row.productTitle
            )}
          </h2>
          <p className="text-caption text-stone mt-1">
            {row.quantity.toLocaleString("en-US")} units · from {row.buyerName ?? "a buyer"}
            {row.buyerKind === "business" && (
              <span className="text-stone/70"> · business buyer</span>
            )}{" "}
            · {formatDate(row.createdAt)}
          </p>
        </div>
        <StatusPill status={row.status} />
      </div>

      {row.note && (
        <div className="border-mist bg-bone-d/40 mb-4 rounded-card border p-3">
          <p className="text-caption text-stone uppercase tracking-[1.5px] mb-1">Buyer's note</p>
          <p className="text-body-sm text-ink whitespace-pre-line">{row.note}</p>
        </div>
      )}

      {isOpen ? (
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:gap-6">
          <form action={respondToQuoteRequest} className="flex flex-1 flex-col gap-3">
            <input type="hidden" name="requestId" value={row.id} />
            <div className="flex flex-wrap gap-3">
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Unit price (INR)
                </span>
                <input
                  type="number"
                  name="unitPriceInr"
                  min={0}
                  inputMode="numeric"
                  placeholder="e.g. 1450"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-36 rounded-input border px-3 py-2 font-mono outline-none"
                />
              </label>
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Lead time (days)
                </span>
                <input
                  type="number"
                  name="leadTimeDays"
                  min={0}
                  inputMode="numeric"
                  placeholder="e.g. 21"
                  className="border-mist bg-paper focus:border-ink text-body-sm w-32 rounded-input border px-3 py-2 font-mono outline-none"
                />
              </label>
            </div>
            <label className="block">
              <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                Note to the buyer
              </span>
              <textarea
                name="note"
                rows={2}
                maxLength={2000}
                placeholder="Terms, customisation options, MOQ notes…"
                className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
              />
            </label>
            <button
              type="submit"
              className="bg-ink text-paper text-body-sm hover:bg-ink/90 inline-flex items-center justify-center self-start rounded-button px-4 py-2 font-medium transition-colors"
            >
              Send quote
            </button>
          </form>
          <form action={declineQuoteRequest} className="md:self-start">
            <input type="hidden" name="requestId" value={row.id} />
            <button
              type="submit"
              className="border-brick text-brick hover:bg-brick-l rounded-button border px-4 py-2 text-body-sm transition-colors"
            >
              Decline
            </button>
          </form>
        </div>
      ) : (
        <div className="border-mist bg-bone-d/40 rounded-card border p-3">
          <p className="text-caption text-stone uppercase tracking-[1.5px] mb-1">
            {row.status === "responded" ? "Your quote" : "Declined"}
          </p>
          {row.status === "responded" && (
            <p className="text-body-sm text-ink">
              {row.sellerQuotedUnitPriceInr != null
                ? `${formatCurrency(row.sellerQuotedUnitPriceInr, "INR", { fromMinor: true })} / unit`
                : "Price on note"}
              {row.sellerLeadTimeDays != null && ` · ${row.sellerLeadTimeDays}-day lead time`}
            </p>
          )}
          {row.sellerResponseNote && (
            <p className="text-body-sm text-ink mt-1 whitespace-pre-line">
              {row.sellerResponseNote}
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function StatusPill({ status }: { status: SellerQuoteRequestRow["status"] }) {
  const map: Record<SellerQuoteRequestRow["status"], { label: string; classes: string }> = {
    open: { label: "Awaiting reply", classes: "bg-bone text-ink border border-mist" },
    responded: { label: "Responded", classes: "bg-sage/10 text-sage border border-sage/30" },
    declined: { label: "Declined", classes: "bg-mist/40 text-stone" },
  };
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
