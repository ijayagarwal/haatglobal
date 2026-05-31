import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db/client";
import { escrowHolds, orderItems, orders, sellers, shipments, users } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";

type Params = Promise<{ orderNumber: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { orderNumber } = await params;
  return {
    title: `Order ${orderNumber}`,
    description: "Your haat order confirmation.",
    robots: { index: false, follow: false },
  };
}

/**
 * /orders/[orderNumber] — confirmation page (Spec §B-05 stub).
 *
 * Open by order number. Anyone with the order number can view it today —
 * that's intentional for guest checkout (the buyer's email + the order
 * number are the recovery handle). Per-user auth gating + a hardened
 * /account/orders list land in P3.C066-070.
 *
 * Shape:
 *   • Big Fraunces "Thank you, {first name}." + order number on its own line.
 *   • Per-seller bundle: items + shipping line + ETA window. "Track your
 *     order" CTA per bundle is a placeholder until the seller marks-packed
 *     flow lands in Phase 4.
 *   • Totals stack + "From the maker" callout strip on the right.
 */
export default async function OrderConfirmationPage({ params }: { params: Params }) {
  const { orderNumber } = await params;

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();

  const [items, shipmentRows, escrowRows] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        orderId: orderItems.orderId,
        sellerId: orderItems.sellerId,
        qty: orderItems.qty,
        unitPriceInrMinor: orderItems.unitPriceInrMinor,
        lineSubtotalMinor: orderItems.lineSubtotalMinor,
        titleSnapshot: orderItems.titleSnapshot,
        photoUrlSnapshot: orderItems.photoUrlSnapshot,
        variantLabelSnapshot: orderItems.variantLabelSnapshot,
        sellerName: users.name,
        sellerBusinessName: sellers.businessName,
        sellerCity: sellers.city,
        sellerState: sellers.state,
      })
      .from(orderItems)
      .leftJoin(sellers, eq(sellers.id, orderItems.sellerId))
      .leftJoin(users, eq(users.id, sellers.userId))
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.id)),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).orderBy(asc(shipments.id)),
    db.select().from(escrowHolds).where(eq(escrowHolds.orderId, order.id)),
  ]);

  // Group items by seller.
  const bySeller = new Map<
    string,
    {
      sellerId: string;
      sellerName: string;
      sellerLocation: string | null;
      lines: typeof items;
      shipment: (typeof shipmentRows)[number] | null;
    }
  >();
  for (const item of items) {
    const sellerId = item.sellerId ?? "unknown";
    const group = bySeller.get(sellerId) ?? {
      sellerId,
      sellerName: item.sellerName ?? item.sellerBusinessName ?? "Artisan",
      sellerLocation:
        item.sellerCity && item.sellerState
          ? `${item.sellerCity}, ${item.sellerState}`
          : (item.sellerCity ?? item.sellerState ?? null),
      lines: [] as typeof items,
      shipment: null as (typeof shipmentRows)[number] | null,
    };
    group.lines.push(item);
    bySeller.set(sellerId, group);
  }
  for (const s of shipmentRows) {
    const key = s.sellerId ?? "unknown";
    const group = bySeller.get(key);
    if (group) group.shipment = s;
  }

  const firstName = order.shipTo.fullName.split(/\s+/)[0] ?? order.shipTo.fullName;
  const fmt = (n: number) => formatCurrency(n, order.currency, { fromMinor: true });
  const groups = Array.from(bySeller.values());

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-12 md:px-8 md:py-16">
      <header className="mb-10">
        <p className="text-label text-sage mb-3 uppercase tracking-[2px]">Order confirmed</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Thank you, {firstName}.
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          {groups.length === 1 ? (
            <>One seller will pack and ship your piece.</>
          ) : (
            <>{groups.length} sellers will pack and ship their pieces separately.</>
          )}{" "}
          We've emailed the confirmation to{" "}
          <span className="text-ink font-medium">{order.buyerEmail}</span>.
        </p>
        <p className="text-caption text-stone mt-3 font-mono">Order {order.orderNumber}</p>
      </header>

      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_320px] md:gap-12">
        <section className="flex flex-col gap-6">
          {groups.map((group) => (
            <article key={group.sellerId} className="border-mist bg-paper rounded-card border p-5">
              <header className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="font-serif text-h4 text-ink">{group.sellerName}</h2>
                {group.shipment?.etaBusinessDaysFrom !== null &&
                  group.shipment?.etaBusinessDaysTo !== null && (
                    <p className="text-caption text-stone">
                      Ships in {group.shipment?.etaBusinessDaysFrom}–
                      {group.shipment?.etaBusinessDaysTo} business days
                    </p>
                  )}
              </header>
              {group.sellerLocation && (
                <p className="text-caption text-stone mb-3">From {group.sellerLocation}</p>
              )}

              <ul className="flex flex-col">
                {group.lines.map((line) => (
                  <li
                    key={line.id}
                    className="border-mist flex gap-4 border-b py-4 last:border-b-0 last:pb-0"
                  >
                    <div className="border-mist bg-bone-d aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-xs border">
                      {line.photoUrlSnapshot ? (
                        // biome-ignore lint/performance/noImgElement: snapshot URL; Next/Image remote patterns land in P6
                        <img
                          src={line.photoUrlSnapshot}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-serif text-body text-ink leading-snug">
                        {line.titleSnapshot}
                      </p>
                      {line.variantLabelSnapshot && (
                        <p className="text-caption text-stone mt-0.5">
                          {line.variantLabelSnapshot}
                        </p>
                      )}
                      <p className="text-caption text-stone mt-1">Qty {line.qty}</p>
                    </div>
                    <p className="text-ink font-serif text-h4 tabular-nums">
                      {fmt(line.lineSubtotalMinor)}
                    </p>
                  </li>
                ))}
              </ul>

              <p className="text-caption text-stone mt-4">
                Tracking goes live once {group.sellerName} marks this bundle packed (Phase 4).
              </p>
            </article>
          ))}
        </section>

        <aside className="md:sticky md:top-6 md:self-start">
          <div className="border-mist bg-paper rounded-card border p-6">
            <h2 className="font-serif text-h3 mb-4">Totals</h2>
            <dl className="text-body-sm flex flex-col gap-2">
              <Row label="Items" value={fmt(order.subtotalMinor)} />
              <Row label="Shipping" value={fmt(order.shippingMinor)} />
              {order.dutyMinor > 0 && <Row label="Import duty" value={fmt(order.dutyMinor)} />}
              {order.taxMinor > 0 && <Row label="Destination tax" value={fmt(order.taxMinor)} />}
              <Row
                emphasis
                label={<span className="font-serif text-ink">Total paid</span>}
                value={<span className="font-serif text-ink text-h4">{fmt(order.totalMinor)}</span>}
              />
            </dl>
            <p className="text-caption text-stone mt-4">
              Held in escrow ({escrowRows.length} {escrowRows.length === 1 ? "seller" : "sellers"})
              until you confirm delivery.
            </p>
          </div>

          <p className="text-caption text-stone mt-4 px-1">
            Shipping to {order.shipTo.fullName} · {order.shipTo.city}, {order.shipTo.country}
          </p>

          <Link
            href="/"
            className="text-stone hover:text-ink text-body-sm mt-6 block text-center underline-offset-4 hover:underline"
          >
            ← Keep wandering the haat
          </Link>
        </aside>
      </div>
    </main>
  );
}

function Row({
  label,
  value,
  emphasis,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div
      className={
        emphasis
          ? "border-mist mt-1 flex items-baseline justify-between border-t pt-3"
          : "flex items-baseline justify-between"
      }
    >
      <dt className="text-stone">{label}</dt>
      <dd className="text-ink tabular-nums">{value}</dd>
    </div>
  );
}
