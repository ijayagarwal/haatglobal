import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { GaPurchase } from "@/components/analytics/GaPurchase";
import { FromTheMaker } from "@/components/buyer/orders/FromTheMaker";
import { OrderItemActions } from "@/components/buyer/orders/OrderItemActions";
import { ShipmentTimeline } from "@/components/buyer/orders/ShipmentTimeline";
import { db } from "@/lib/db/client";
import {
  escrowHolds,
  orderItems,
  orders,
  products,
  sellerStories,
  sellers,
  shipments,
  users,
} from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { resolveOrderViewer } from "@/lib/orders/access-key";
import { sellerDisplayName } from "@/lib/seller/display-name";
import { prettyCarrier } from "@/lib/seller/mark-packed-pure";
import { storyPublicUrl } from "@/lib/storage/story";

type Params = Promise<{ orderNumber: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { orderNumber } = await params;
  return {
    title: `Order ${orderNumber}`,
    description: "Your haat order — track shipments + leave reviews.",
    robots: { index: false, follow: false },
  };
}

/**
 * /orders/[orderNumber] — Design System v2 §09 B-05 order tracking.
 *
 * One URL covers the confirmation moment + ongoing tracking. It opens for
 * the signed-in owner (or an admin), or with the order's access key (?k=),
 * which checkout and every order email include — so guests get in, but a
 * sequential order number alone reveals nothing (lib/orders/access-key.ts).
 *
 * Hero copy is status-aware:
 *   • Any shipment still in pending_pack → "Thank you, {firstName}."
 *     + "Ships in N-M business days" promise.
 *   • Every shipment shipped → "On its way."
 *   • Every shipment delivered → "Delivered." with delivery dates.
 *   • Any shipment in exception/cancelled → amber banner above.
 *
 * Per per-seller bundle: header + lines (photo + title + variant + qty
 * + line total + per-item actions row) + vertical ShipmentTimeline +
 * a small FromTheMaker callout.
 *
 * Right column: totals + escrow line + ship-to summary.
 */
export default async function OrderTrackingPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orderNumber }, sp] = await Promise.all([params, searchParams]);
  const key = typeof sp.k === "string" ? sp.k : null;

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();
  // Signed out with no valid key → sign in and come back; signed in as
  // someone else → the order doesn't exist for them.
  const { viewer, signedIn } = await resolveOrderViewer(order, key);
  if (!viewer) {
    if (!signedIn) redirect(`/login?next=${encodeURIComponent(`/orders/${orderNumber}`)}`);
    notFound();
  }
  // Links to this order's sub-pages keep the key for guests.
  const keyQuery = viewer === "link" && key ? `?k=${encodeURIComponent(key)}` : "";

  const [items, shipmentRows, escrowRows] = await Promise.all([
    db
      .select({
        id: orderItems.id,
        productId: orderItems.productId,
        productSlug: products.slug,
        sellerId: orderItems.sellerId,
        qty: orderItems.qty,
        lineSubtotalMinor: orderItems.lineSubtotalMinor,
        titleSnapshot: orderItems.titleSnapshot,
        photoUrlSnapshot: orderItems.photoUrlSnapshot,
        variantLabelSnapshot: orderItems.variantLabelSnapshot,
        sellerName: users.name,
        sellerBusinessName: sellers.businessName,
        sellerCity: sellers.city,
        sellerState: sellers.state,
        sellerCraft: sellerStories.craft,
        sellerStorySlug: sellerStories.slug,
        sellerWorkshopPhotos: sellerStories.workshopPhotos,
      })
      .from(orderItems)
      .leftJoin(products, eq(products.id, orderItems.productId))
      .leftJoin(sellers, eq(sellers.id, orderItems.sellerId))
      .leftJoin(users, eq(users.id, sellers.userId))
      .leftJoin(sellerStories, eq(sellerStories.sellerId, sellers.id))
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.id)),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)).orderBy(asc(shipments.id)),
    db.select().from(escrowHolds).where(eq(escrowHolds.orderId, order.id)),
  ]);

  // Group by seller — each group gets a bundle card.
  type Group = {
    sellerId: string;
    sellerName: string;
    sellerLocation: string | null;
    sellerCraft: string | null;
    storySlug: string | null;
    portraitUrl: string | null;
    lines: typeof items;
    shipment: (typeof shipmentRows)[number] | null;
  };
  const bySeller = new Map<string, Group>();
  for (const item of items) {
    const sellerId = item.sellerId ?? "unknown";
    const first = bySeller.get(sellerId);
    if (first) {
      first.lines.push(item);
      continue;
    }
    const path = item.sellerWorkshopPhotos?.[0]?.path ?? null;
    bySeller.set(sellerId, {
      sellerId,
      sellerName: sellerDisplayName({
        businessName: item.sellerBusinessName,
        personalName: item.sellerName,
      }),
      sellerLocation:
        item.sellerCity && item.sellerState
          ? `${item.sellerCity}, ${item.sellerState}`
          : (item.sellerCity ?? item.sellerState ?? null),
      sellerCraft: item.sellerCraft,
      storySlug: item.sellerStorySlug,
      portraitUrl: path ? (/^https?:\/\//.test(path) ? path : storyPublicUrl(path)) : null,
      lines: [item],
      shipment: null,
    });
  }
  for (const s of shipmentRows) {
    const key = s.sellerId ?? "unknown";
    const group = bySeller.get(key);
    if (group) group.shipment = s;
  }

  const groups = Array.from(bySeller.values());
  const firstName = order.shipTo.fullName.split(/\s+/)[0] ?? order.shipTo.fullName;
  const fmt = (n: number) => formatCurrency(n, order.currency, { fromMinor: true });

  // Status-aware hero copy. We summarise across bundles — every-delivered
  // is the "celebrate" state; any-exception is the "alert" state; default
  // is the post-checkout "thank you" copy.
  const everyDelivered =
    groups.length > 0 && groups.every((g) => g.shipment?.status === "delivered");
  const anyException = groups.some(
    (g) => g.shipment?.status === "exception" || g.shipment?.status === "cancelled",
  );
  const anyShipped = groups.some((g) => {
    const s = g.shipment?.status;
    return s === "shipped" || s === "in_transit" || s === "out_for_delivery" || s === "delivered";
  });

  const heroKicker = everyDelivered ? "Delivered" : anyShipped ? "On its way" : "Order confirmed";
  const heroHeadline = everyDelivered
    ? `Delivered to you, ${firstName}.`
    : anyShipped
      ? `On its way, ${firstName}.`
      : `Thank you, ${firstName}.`;

  // GA4 purchase — fire only on the fresh confirmation view (within 30 min
  // of placing), not on every later tracking visit to this same URL.
  // transaction_id dedupes in GA regardless.
  const placedRecently = Date.now() - new Date(order.placedAt).getTime() < 30 * 60 * 1000;

  return (
    <main className="mx-auto max-w-[1080px] px-6 py-12 md:px-8 md:py-16">
      {placedRecently && (
        <GaPurchase
          transactionId={order.orderNumber}
          value={Number(order.totalMinor) / 100}
          currency={order.currency}
          items={items.map((it) => ({
            item_id: it.productId ?? it.id,
            item_name: it.titleSnapshot,
            price: Number(it.lineSubtotalMinor) / 100,
            quantity: it.qty,
          }))}
        />
      )}
      <header className="mb-10">
        <p
          className={
            everyDelivered
              ? "text-label text-sage mb-3 uppercase tracking-[2px]"
              : anyShipped
                ? "text-label text-indigo mb-3 uppercase tracking-[2px]"
                : "text-label text-sage mb-3 uppercase tracking-[2px]"
          }
        >
          {heroKicker}
        </p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          {heroHeadline}
        </h1>
        <p className="text-body text-stone mt-3 max-w-prose">
          {everyDelivered ? (
            <>Everything you ordered has landed. Leave a review when you have a moment.</>
          ) : groups.length === 1 ? (
            <>One seller is packing and shipping your piece.</>
          ) : (
            <>{groups.length} sellers ship their pieces separately.</>
          )}{" "}
          We've emailed updates to <span className="text-ink font-medium">{order.buyerEmail}</span>.
        </p>
        <p className="text-caption text-stone mt-3 font-mono">Order {order.orderNumber}</p>

        {anyException && (
          <div className="border-amber bg-amber-l mt-6 rounded-card border p-4 text-body-sm">
            <p className="text-amber font-medium">A shipment hit a snag.</p>
            <p className="text-ink/80 mt-1">
              Use the "Issue with item" link below the affected line — we'll sort it within one
              business day.
            </p>
          </div>
        )}
      </header>

      <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_320px] md:gap-12">
        <section className="flex flex-col gap-6">
          {groups.map((group) => (
            <article key={group.sellerId} className="border-mist bg-paper rounded-card border p-5">
              <header className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <h2 className="font-serif text-h4 text-ink">{group.sellerName}</h2>
                  {group.sellerLocation && (
                    <p className="text-caption text-stone mt-0.5">From {group.sellerLocation}</p>
                  )}
                </div>
                {group.shipment?.etaBusinessDaysFrom !== null &&
                  group.shipment?.etaBusinessDaysTo !== null &&
                  group.shipment && (
                    <p className="text-caption text-stone">
                      Window: {group.shipment.etaBusinessDaysFrom}–
                      {group.shipment.etaBusinessDaysTo} business days
                    </p>
                  )}
              </header>

              <ul className="flex flex-col">
                {group.lines.map((line) => (
                  <li
                    key={line.id}
                    className="border-mist flex gap-4 border-b py-4 last:border-b-0 last:pb-0"
                  >
                    <div className="border-mist bg-bone-d relative aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-xs border">
                      {line.photoUrlSnapshot ? (
                        <Image
                          src={line.photoUrlSnapshot}
                          alt=""
                          fill
                          sizes="64px"
                          className="object-cover"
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
                      {line.productSlug && (
                        <OrderItemActions
                          orderItemId={line.id}
                          productSlug={line.productSlug}
                          productTitle={line.titleSnapshot}
                          orderNumber={order.orderNumber}
                          keyQuery={keyQuery}
                          isDelivered={group.shipment?.status === "delivered"}
                        />
                      )}
                    </div>
                    <p className="text-ink font-serif text-h4 tabular-nums">
                      {fmt(line.lineSubtotalMinor)}
                    </p>
                  </li>
                ))}
              </ul>

              {group.shipment && (
                <div className="border-mist mt-5 border-t pt-5">
                  <h3 className="text-label text-stone mb-4 uppercase tracking-[1.5px]">
                    Progress
                  </h3>
                  <ShipmentTimeline
                    status={group.shipment.status}
                    packedAt={group.shipment.packedAt}
                    shippedAt={group.shipment.shippedAt}
                    deliveredAt={group.shipment.deliveredAt}
                  />
                  {/* Real tracking, once the seller has entered it. The
                      legacy mock carrier's fabricated numbers stay hidden. */}
                  {group.shipment.awb && group.shipment.carrier !== "mock" && (
                    <p className="text-caption text-stone mt-4">
                      {prettyCarrier(group.shipment.carrier)} tracking:{" "}
                      <span className="text-ink font-mono">{group.shipment.awb}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="mt-5">
                <FromTheMaker
                  sellerName={group.sellerName}
                  sellerCraft={group.sellerCraft}
                  sellerLocation={group.sellerLocation}
                  storySlug={group.storySlug}
                  portraitUrl={group.portraitUrl}
                />
              </div>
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
            Shipping to {order.shipTo.fullName} · {order.shipTo.city},{" "}
            {order.shipTo.country === "OTHER"
              ? (order.shipTo.countryName ?? "Other")
              : order.shipTo.country}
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
