import { asc, desc, eq, inArray } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { db } from "@/lib/db/client";
import { orders, refundRequests, sellers, users } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { REFUND_REASON_LABELS } from "@/lib/refunds/types";
import { DecideRefundForm } from "./DecideRefundForm";

export const metadata = { title: "Refund queue" };

/**
 * /admin/refunds — Plan P4.C062.
 *
 * Queue of refund requests that need admin attention: every
 * contested request plus any auto-routed-but-not-auto-approved
 * request (Tier 3 full-return, $500+ soft disputes).
 *
 * Each row shows the buyer's reason + note + photos, the seller's
 * contest note (when filed), the auto-router's decision, and the
 * three CTAs (approve / deny / split).
 */
export default async function AdminRefundsQueue() {
  const rows = await db
    .select({
      id: refundRequests.id,
      status: refundRequests.status,
      reason: refundRequests.reason,
      tier: refundRequests.tier,
      resolution: refundRequests.resolution,
      note: refundRequests.note,
      contestNote: refundRequests.contestNote,
      lineAmountMinor: refundRequests.lineAmountMinor,
      refundedAmountMinor: refundRequests.refundedAmountMinor,
      currency: refundRequests.currency,
      photoUrls: refundRequests.photoUrls,
      createdAt: refundRequests.createdAt,
      contestedAt: refundRequests.contestedAt,
      orderNumber: orders.orderNumber,
      buyerEmail: orders.buyerEmail,
      sellerBusinessName: sellers.businessName,
      sellerName: users.name,
    })
    .from(refundRequests)
    .innerJoin(orders, eq(orders.id, refundRequests.orderId))
    .leftJoin(sellers, eq(sellers.id, refundRequests.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(inArray(refundRequests.status, ["contested", "pending"]))
    .orderBy(desc(refundRequests.contestedAt), asc(refundRequests.createdAt));

  return (
    <div>
      <div className="mb-6 flex items-baseline justify-between">
        <h1 className="font-serif text-h1">Refund queue</h1>
        <span className="text-body-sm text-stone">
          {rows.length} {rows.length === 1 ? "request" : "requests"} waiting
        </span>
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="Nothing to decide."
            description="Contested refunds and high-value soft disputes land here. Quiet queue = happy buyers + sellers."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <li key={r.id}>
              <Card>
                <article>
                  <header className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                    <div>
                      <p className="text-label text-stone uppercase tracking-[1.5px]">
                        {r.sellerBusinessName ?? r.sellerName ?? "Seller"} · {r.orderNumber}
                      </p>
                      <h2 className="font-serif text-h3 mt-1">
                        {(REFUND_REASON_LABELS as Record<string, string | undefined>)[r.reason] ??
                          r.reason.replace(/_/g, " ")}
                      </h2>
                      <p className="text-caption text-stone mt-1">
                        Filed {formatDate(r.createdAt)}
                        {r.contestedAt && ` · contested ${formatDate(r.contestedAt)}`} · tier{" "}
                        {r.tier.replace(/_/g, " ")}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="text-body font-serif">
                        {formatCurrency(r.lineAmountMinor, r.currency, { fromMinor: true })}
                      </p>
                      <p className="text-caption text-stone">
                        Auto-router pick: {r.resolution ? r.resolution.replace(/_/g, " ") : "—"}
                      </p>
                    </div>
                  </header>

                  <div className="grid gap-4 md:grid-cols-2">
                    <section>
                      <p className="text-label text-stone uppercase tracking-[1.5px] mb-1">Buyer</p>
                      <p className="text-body-sm text-ink font-mono">{r.buyerEmail}</p>
                      {r.note && (
                        <blockquote className="border-mist bg-bone-d/40 text-body-sm text-ink/80 mt-2 rounded-card border-l-2 p-3 italic">
                          "{r.note}"
                        </blockquote>
                      )}
                      {r.photoUrls.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {r.photoUrls.map((url) => (
                            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                              {/* biome-ignore lint/performance/noImgElement: Supabase Storage public URL */}
                              <img
                                src={url}
                                alt="Buyer evidence"
                                className="border-mist h-16 w-16 rounded border object-cover"
                              />
                            </a>
                          ))}
                        </div>
                      )}
                    </section>

                    <section>
                      <p className="text-label text-stone uppercase tracking-[1.5px] mb-1">
                        Seller contest
                      </p>
                      {r.contestNote ? (
                        <blockquote className="border-mist bg-bone-d/40 text-body-sm text-ink/80 rounded-card border-l-2 p-3 italic">
                          "{r.contestNote}"
                        </blockquote>
                      ) : (
                        <p className="text-body-sm text-stone italic">
                          (No contest filed — request awaiting auto-route review.)
                        </p>
                      )}
                    </section>
                  </div>

                  <div className="border-mist mt-4 border-t pt-4">
                    <DecideRefundForm
                      refundRequestId={r.id}
                      lineAmountMinor={r.lineAmountMinor}
                      currency={r.currency}
                    />
                  </div>
                </article>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
