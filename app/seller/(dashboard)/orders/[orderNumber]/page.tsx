import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, orders, products, refundRequests, sellers, shipments } from "@/lib/db/schema";
import { signOrderDocUrl } from "@/lib/docs/store";
import { formatCurrency, formatDate } from "@/lib/i18n/format";
import { loadLedgerHolds } from "@/lib/payouts/ledger";
import { REFUND_CONTEST_WINDOW_HOURS } from "@/lib/refunds/contest-window";
import { REFUND_REASON_LABELS } from "@/lib/refunds/types";
import { prettyCarrier } from "@/lib/seller/mark-packed-pure";
import { AdvanceShipmentForm } from "./AdvanceShipmentForm";
import { ContestRefundForm } from "./ContestRefundForm";
import { MarkPackedForm } from "./MarkPackedForm";

export const metadata = { title: "Order" };

/**
 * /seller/orders/[orderNumber] — Plan P4.C042.
 *
 * Seller-side detail view for a single order, scoped to *this seller's*
 * bundle (a multi-seller order shows the same orderNumber to two
 * sellers, each seeing their own lines + shipment row).
 *
 * Layout: left = buyer ship-to + actions, right = items + status.
 * On mobile, sections stack.
 *
 * The mark-packed CTA (P4.C043) sits at the top of the actions panel
 * and is the only thing visible until the bundle ships; after that
 * the panel becomes a label download + tracking number reference.
 */
export default async function SellerOrderDetailPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const { orderNumber } = await params;
  const profile = await requireSeller(`/seller/orders/${orderNumber}`);

  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) notFound();

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      shipTo: orders.shipTo,
      currency: orders.currency,
      buyerEmail: orders.buyerEmail,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();

  const items = await db
    .select({
      id: orderItems.id,
      qty: orderItems.qty,
      titleSnapshot: orderItems.titleSnapshot,
      variantLabelSnapshot: orderItems.variantLabelSnapshot,
      photoUrlSnapshot: orderItems.photoUrlSnapshot,
      lineSubtotalMinor: orderItems.lineSubtotalMinor,
      unitPriceInrMinor: orderItems.unitPriceInrMinor,
      sellerUnitPriceInrMinor: orderItems.sellerUnitPriceInrMinor,
      // The seller's own private note on this product — their fulfilment
      // memo, surfaced here now that an order has come in.
      sellerNote: products.sellerNote,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(and(eq(orderItems.orderId, order.id), eq(orderItems.sellerId, seller.id)))
    .orderBy(asc(orderItems.id));

  // 404 if the seller has no lines on this order — never leak data.
  if (items.length === 0) notFound();

  // Refund requests on this seller's bundle (P4.C061). The seller
  // can contest a resolution within the 48h SLA window; outside it,
  // the request shows but the contest CTA is disabled.
  const refundRows = await db
    .select({
      id: refundRequests.id,
      status: refundRequests.status,
      reason: refundRequests.reason,
      tier: refundRequests.tier,
      resolution: refundRequests.resolution,
      note: refundRequests.note,
      lineAmountMinor: refundRequests.lineAmountMinor,
      refundedAmountMinor: refundRequests.refundedAmountMinor,
      currency: refundRequests.currency,
      photoUrls: refundRequests.photoUrls,
      createdAt: refundRequests.createdAt,
      contestedAt: refundRequests.contestedAt,
    })
    .from(refundRequests)
    .where(and(eq(refundRequests.orderId, order.id), eq(refundRequests.sellerId, seller.id)));

  const [shipment] = await db
    .select({
      id: shipments.id,
      status: shipments.status,
      carrier: shipments.carrier,
      awb: shipments.awb,
      labelUrl: shipments.labelUrl,
      totalWeightG: shipments.totalWeightG,
      shippingMinor: shipments.shippingMinor,
      currency: shipments.currency,
      etaFrom: shipments.etaBusinessDaysFrom,
      etaTo: shipments.etaBusinessDaysTo,
      packedAt: shipments.packedAt,
      shippedAt: shipments.shippedAt,
      deliveredAt: shipments.deliveredAt,
      commercialInvoicePath: shipments.commercialInvoicePath,
      packingListPath: shipments.packingListPath,
      certificateOfOriginPath: shipments.certificateOfOriginPath,
    })
    .from(shipments)
    .where(and(eq(shipments.orderId, order.id), eq(shipments.sellerId, seller.id)))
    .limit(1);

  const sellerSubtotalMinor = items.reduce((s, l) => s + Number(l.lineSubtotalMinor), 0);
  // The seller's earnings come from the payout ledger — the same figures the
  // payouts page shows and the admin pays (lib/payouts/ledger.ts).
  const [hold] = await loadLedgerHolds({ sellerId: seller.id, orderId: order.id, limit: 1 });
  const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });
  const logisticsInrMinor =
    (hold?.shippingInrMinor ?? 0) + (hold?.dutyInrMinor ?? 0) + (hold?.taxInrMinor ?? 0);

  // Mint signed download URLs (5-min TTL) for whichever customs docs
  // have been generated. Server-render the hrefs so the seller's
  // browser fetches the PDF directly from Supabase Storage.
  const docCandidates: Array<{ label: string; path: string | null }> = shipment
    ? [
        { label: "Commercial invoice", path: shipment.commercialInvoicePath },
        { label: "Packing list", path: shipment.packingListPath },
        { label: "Certificate of origin", path: shipment.certificateOfOriginPath },
      ]
    : [];
  const docSignings = await Promise.all(
    docCandidates.map(async (c) =>
      c.path ? { label: c.label, url: await signOrderDocUrl(c.path) } : null,
    ),
  );
  const availableDocs: Array<{ label: string; url: string }> = [];
  for (const d of docSignings) {
    if (d?.url) availableDocs.push({ label: d.label, url: d.url });
  }

  return (
    <div>
      <Link
        href="/seller/orders"
        className="text-body-sm text-stone hover:text-ink mb-4 inline-block"
      >
        ← All orders
      </Link>

      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-h1 mb-1">
            Order <span className="font-mono text-h2">{order.orderNumber}</span>
          </h1>
          <p className="text-body text-stone">Placed {formatDate(order.placedAt)}</p>
        </div>
        <ShipmentStatusPill status={shipment?.status ?? null} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        {/* Actions + ship-to panel */}
        <div className="flex flex-col gap-6">
          <Card>
            <h2 className="font-serif text-h3 mb-4">Pack &amp; ship</h2>
            {shipment ? (
              <ShipmentActions shipment={shipment} />
            ) : (
              <p className="text-body-sm text-stone">
                No shipment row exists yet. This order may still be settling — refresh in a few
                seconds.
              </p>
            )}
          </Card>

          {shipment && shipment.status !== "pending_pack" && (
            <Card>
              <h2 className="font-serif text-h3 mb-3">Customs docs</h2>
              {availableDocs.length > 0 ? (
                <ul className="flex flex-col gap-2">
                  {availableDocs.map((d) => (
                    <li key={d.label}>
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-body-sm text-ink hover:text-indigo inline-flex items-center gap-2 underline-offset-2 hover:underline"
                      >
                        <span aria-hidden>↓</span>
                        {d.label}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-body-sm text-stone">
                  Docs are being generated. Refresh in a few seconds — commercial invoice, packing
                  list, and certificate of origin will appear here.
                </p>
              )}
              <p className="text-caption text-stone mt-3">Download links expire after 5 minutes.</p>
            </Card>
          )}

          {refundRows.map((req) => (
            <Card key={req.id}>
              <RefundRequestCard request={req} orderCurrency={order.currency} />
            </Card>
          ))}

          <Card>
            <h2 className="font-serif text-h3 mb-3">Ship to</h2>
            <address className="text-body not-italic">
              <div className="font-medium">{order.shipTo.fullName}</div>
              <div>{order.shipTo.line1}</div>
              {order.shipTo.line2 && <div>{order.shipTo.line2}</div>}
              <div>
                {order.shipTo.city}, {order.shipTo.region} {order.shipTo.postalCode}
              </div>
              <div className="text-stone uppercase tracking-[1px] text-caption mt-1">
                {order.shipTo.country === "OTHER"
                  ? (order.shipTo.countryName ?? "Other")
                  : order.shipTo.country}
              </div>
            </address>
            <div className="text-body-sm text-stone mt-4">
              Buyer email: <span className="text-ink">{order.buyerEmail}</span>
            </div>
          </Card>
        </div>

        {/* Items + totals */}
        <Card>
          <h2 className="font-serif text-h3 mb-4">In this bundle</h2>
          <ul className="divide-mist divide-y">
            {items.map((it) => (
              <li key={it.id} className="flex items-start gap-4 py-3">
                {it.photoUrlSnapshot ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={it.photoUrlSnapshot}
                    alt=""
                    className="border-mist h-16 w-16 flex-shrink-0 rounded border object-cover"
                  />
                ) : (
                  <div className="border-mist bg-bone-d h-16 w-16 flex-shrink-0 rounded border" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-body font-medium">{it.titleSnapshot}</div>
                  {it.variantLabelSnapshot && (
                    <div className="text-body-sm text-stone">{it.variantLabelSnapshot}</div>
                  )}
                  <div className="text-body-sm text-stone mt-1">Qty: {it.qty}</div>
                  {it.sellerNote && (
                    <div className="border-amber/40 bg-amber-l/40 text-body-sm text-ink mt-2 rounded-card border px-3 py-2">
                      <span className="text-caption text-stone block uppercase tracking-[1px]">
                        Your note
                      </span>
                      <span className="whitespace-pre-line">{it.sellerNote}</span>
                    </div>
                  )}
                </div>
                <div className="text-end">
                  {/* Your price is what you receive; the buyer's figure (with
                      haat's margin, in their currency) underneath. */}
                  <div className="text-body tabular-nums font-medium">
                    {inr(Number(it.sellerUnitPriceInrMinor ?? it.unitPriceInrMinor) * it.qty)}
                  </div>
                  <div className="text-caption text-stone tabular-nums">
                    buyer paid{" "}
                    {formatCurrency(Number(it.lineSubtotalMinor), order.currency, {
                      fromMinor: true,
                    })}
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <div className="border-mist mt-4 border-t pt-4">
            <div className="text-body-sm flex justify-between">
              <span className="text-stone">Buyer paid</span>
              <span className="tabular-nums font-medium">
                {formatCurrency(sellerSubtotalMinor, order.currency, { fromMinor: true })}
              </span>
            </div>
            {hold && (
              <div className="border-mist mt-3 border-t pt-3">
                <p className="text-label text-stone uppercase tracking-[1.5px] mb-2">
                  What you receive (INR)
                </p>
                {hold.payout.model === "seller_price" ? (
                  <>
                    <div className="text-body-sm flex justify-between">
                      <span className="text-stone">Your price × qty</span>
                      <span className="tabular-nums">{inr(hold.goodsSellerInrMinor ?? 0)}</span>
                    </div>
                    {logisticsInrMinor > 0 && (
                      <div className="text-body-sm mt-1 flex justify-between">
                        <span className="text-stone">Shipping &amp; duties (for your courier)</span>
                        <span className="tabular-nums">+ {inr(logisticsInrMinor)}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-body-sm flex justify-between">
                    <span className="text-stone">haat fee · 8% (terms this order was sold on)</span>
                    <span className="tabular-nums text-madder">
                      − {inr(hold.payout.commissionInrMinor)}
                    </span>
                  </div>
                )}
                <div className="text-body mt-2 flex justify-between border-t border-mist pt-2 font-medium">
                  <span>You receive</span>
                  <span className="tabular-nums">{inr(hold.payout.payoutInrMinor)}</span>
                </div>
                <p className="text-caption text-stone mt-1">
                  {hold.stage === "paid_out"
                    ? "Paid — see Payouts for the bank reference."
                    : hold.stage === "ready"
                      ? "Ready — goes out in the next payout."
                      : hold.stage === "in_window" && hold.releaseAt
                        ? `Ready on ${formatDate(hold.releaseAt)}, once the buyer's window closes.`
                        : hold.stage === "frozen"
                          ? "On hold while we look into this order."
                          : hold.stage === "refunded"
                            ? "Refunded to the buyer."
                            : "Becomes payable after delivery and the buyer's window."}
                </p>
              </div>
            )}
            {shipment && (
              <div className="text-body-sm mt-3 flex justify-between">
                <span className="text-stone">Bundle weight</span>
                <span className="tabular-nums">{shipment.totalWeightG} g</span>
              </div>
            )}
            {shipment?.etaFrom != null && shipment.etaTo != null && (
              <div className="text-body-sm mt-2 flex justify-between">
                <span className="text-stone">ETA quoted</span>
                <span className="tabular-nums">
                  {shipment.etaFrom}–{shipment.etaTo} business days
                </span>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function ShipmentActions({
  shipment,
}: {
  shipment: {
    id: string;
    status: string;
    carrier: string;
    awb: string | null;
    labelUrl: string | null;
    packedAt: Date | null;
  };
}) {
  if (shipment.status === "pending_pack") {
    return (
      <div>
        <p className="text-body-sm text-stone mb-2">
          Pack the items into one parcel, book your courier, and enter the tracking ID from the
          receipt below. We'll save it, generate your customs paperwork, and email the buyer that
          it's on the way — all in one step.
        </p>
        <p className="text-caption text-stone mb-4">Aim to pack within 48 hours of the order.</p>
        <MarkPackedForm shipmentId={shipment.id} />
      </div>
    );
  }

  // A working print target regardless of when the shipment was booked:
  // real carrier labels use their own URL; mock / legacy example.test
  // rows fall back to our own printable packing slip.
  const labelHref =
    shipment.labelUrl && !shipment.labelUrl.includes("example.test")
      ? shipment.labelUrl
      : `/seller/shipping-label/${shipment.id}`;
  // Our own slip opens same-tab (internal route); a real carrier PDF
  // opens in a new tab.
  const labelIsInternal = labelHref.startsWith("/seller/shipping-label/");

  return (
    <div className="text-body-sm flex flex-col gap-3">
      <div className="flex justify-between">
        <span className="text-stone">Carrier</span>
        <span className="font-medium">{prettyCarrier(shipment.carrier)}</span>
      </div>
      {shipment.awb && (
        <div className="flex justify-between">
          <span className="text-stone">Tracking</span>
          <span className="font-mono">{shipment.awb}</span>
        </div>
      )}
      {shipment.packedAt && (
        <div className="flex justify-between">
          <span className="text-stone">Packed</span>
          <span>{formatDate(shipment.packedAt)}</span>
        </div>
      )}
      <a
        href={labelHref}
        {...(labelIsInternal ? {} : { target: "_blank", rel: "noopener noreferrer" })}
        className="bg-ink text-paper hover:bg-ink/90 mt-2 inline-flex items-center justify-center rounded px-4 py-2 font-medium transition-colors"
      >
        Print label
      </a>

      {/* Forward-movement controls. Until a carrier webhook integration is
          live, the seller keeps the buyer's tracking honest by hand:
          packed → shipped → delivered. */}
      {shipment.status === "packed" ? (
        <div className="border-mist border-t pt-3">
          <p className="text-caption text-stone mb-1">
            Handed the parcel to the courier? Mark it shipped so the buyer's tracking advances.
          </p>
          <AdvanceShipmentForm
            shipmentId={shipment.id}
            target="shipped"
            label="Mark as shipped"
            pendingLabel="Updating…"
          />
        </div>
      ) : shipment.status === "shipped" ||
        shipment.status === "in_transit" ||
        shipment.status === "out_for_delivery" ? (
        <div className="border-mist border-t pt-3">
          <p className="text-caption text-stone mb-1">
            Once the buyer has the parcel, mark it delivered. This starts the escrow-release window
            and invites the buyer to review.
          </p>
          <AdvanceShipmentForm
            shipmentId={shipment.id}
            target="delivered"
            label="Mark as delivered"
            pendingLabel="Updating…"
          />
        </div>
      ) : shipment.status === "delivered" ? (
        <p className="text-body-sm text-sage border-mist border-t pt-3">
          Delivered. Payout releases from escrow after the return window.
        </p>
      ) : null}
    </div>
  );
}

function RefundRequestCard({
  request,
  orderCurrency,
}: {
  request: {
    id: string;
    status: string;
    reason: string;
    tier: string;
    resolution: string | null;
    note: string | null;
    lineAmountMinor: number;
    refundedAmountMinor: number | null;
    currency: string;
    photoUrls: string[];
    createdAt: Date;
    contestedAt: Date | null;
  };
  orderCurrency: string;
}) {
  const reasonLabel =
    (REFUND_REASON_LABELS as Record<string, string | undefined>)[request.reason] ??
    request.reason.replace(/_/g, " ");
  const ageHours = (Date.now() - request.createdAt.getTime()) / (60 * 60 * 1000);
  const withinSla = ageHours <= REFUND_CONTEST_WINDOW_HOURS;
  const isContestable =
    withinSla &&
    (request.status === "pending" ||
      request.status === "approved" ||
      request.status === "refunded");

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-serif text-h3">Refund request</h2>
        <RefundStatusPill status={request.status} />
      </div>

      <dl className="text-body-sm flex flex-col gap-2">
        <Row label="Reason" value={reasonLabel} />
        <Row
          label="Refunded"
          value={
            request.refundedAmountMinor != null
              ? `${formatCurrency(request.refundedAmountMinor, request.currency, {
                  fromMinor: true,
                })} of ${formatCurrency(request.lineAmountMinor, orderCurrency, {
                  fromMinor: true,
                })}`
              : `Pending — line ${formatCurrency(request.lineAmountMinor, orderCurrency, {
                  fromMinor: true,
                })}`
          }
        />
        <Row label="Filed" value={formatDate(request.createdAt)} />
      </dl>

      {request.note && (
        <blockquote className="border-mist bg-bone-d/40 text-body-sm text-ink/80 mt-4 rounded-card border-l-2 p-3 italic">
          "{request.note}"
        </blockquote>
      )}

      {request.photoUrls.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {request.photoUrls.map((url) => (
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

      <div className="border-mist mt-4 border-t pt-4">
        {request.status === "contested" ? (
          <p className="text-body-sm text-stone">
            Under admin review. We'll email both sides with the decision within one business day.
          </p>
        ) : isContestable ? (
          <ContestRefundForm refundRequestId={request.id} />
        ) : (
          <p className="text-body-sm text-stone">
            Contest window closed ({REFUND_CONTEST_WINDOW_HOURS}h from filing). For exceptions,
            reach support.
          </p>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-stone">{label}</dt>
      <dd className="text-ink text-end">{value}</dd>
    </div>
  );
}

function RefundStatusPill({ status }: { status: string }) {
  const label = status.replace(/_/g, " ");
  const className =
    status === "refunded"
      ? "bg-sage-l text-sage"
      : status === "denied"
        ? "bg-stone-l text-stone"
        : status === "contested"
          ? "bg-indigo-l text-indigo"
          : "bg-amber-l text-amber";
  return (
    <span
      className={`${className} text-caption inline-flex items-center gap-1 rounded-pill px-2 py-0.5 font-medium uppercase tracking-[0.5px]`}
    >
      {label}
    </span>
  );
}

function ShipmentStatusPill({ status }: { status: string | null }) {
  if (!status) {
    return (
      <span className="text-caption bg-amber-l text-amber inline-flex items-center gap-1 rounded-pill px-3 py-1 font-medium uppercase tracking-[0.5px]">
        Pending pack
      </span>
    );
  }
  const label = status.replace(/_/g, " ");
  const className =
    status === "delivered"
      ? "bg-sage-l text-sage"
      : status === "exception" || status === "cancelled"
        ? "bg-madder-l text-madder"
        : status === "pending_pack"
          ? "bg-amber-l text-amber"
          : "bg-indigo-l text-indigo";
  return (
    <span
      className={`${className} text-caption inline-flex items-center gap-1 rounded-pill px-3 py-1 font-medium uppercase tracking-[0.5px]`}
    >
      {label}
    </span>
  );
}
