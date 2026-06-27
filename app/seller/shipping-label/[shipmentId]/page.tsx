import { and, asc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, orders, sellers, shipments } from "@/lib/db/schema";
import { prettyCarrier } from "@/lib/seller/mark-packed-pure";
import { PrintButton } from "./PrintButton";

export const metadata = { title: "Shipping label", robots: { index: false, follow: false } };

/**
 * /seller/shipping-label/[shipmentId] — printable packing label.
 *
 * Deliberately OUTSIDE the (dashboard) route group so it renders without
 * the seller nav chrome — a clean, A6-ish slip the seller prints and
 * tapes to the box. In mock/test logistics mode this IS the label; once
 * a real carrier is wired its own label PDF takes over and this stays a
 * useful packing slip.
 *
 * Ownership: scoped to the signed-in seller's own shipment. A foreign or
 * unknown shipment id 404s — never leak another seller's buyer address.
 */
export default async function ShippingLabelPage({
  params,
}: {
  params: Promise<{ shipmentId: string }>;
}) {
  const { shipmentId } = await params;
  const profile = await requireSeller(`/seller/shipping-label/${shipmentId}`);

  const [seller] = await db
    .select({
      id: sellers.id,
      businessName: sellers.businessName,
      city: sellers.city,
      state: sellers.state,
      pincode: sellers.pincode,
    })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) notFound();

  const [shipment] = await db
    .select({
      id: shipments.id,
      orderId: shipments.orderId,
      status: shipments.status,
      carrier: shipments.carrier,
      awb: shipments.awb,
      totalWeightG: shipments.totalWeightG,
    })
    .from(shipments)
    .where(and(eq(shipments.id, shipmentId), eq(shipments.sellerId, seller.id)))
    .limit(1);
  if (!shipment) notFound();

  const [order] = await db
    .select({ orderNumber: orders.orderNumber, placedAt: orders.placedAt, shipTo: orders.shipTo })
    .from(orders)
    .where(eq(orders.id, shipment.orderId))
    .limit(1);
  if (!order) notFound();

  const items = await db
    .select({
      id: orderItems.id,
      qty: orderItems.qty,
      titleSnapshot: orderItems.titleSnapshot,
      variantLabelSnapshot: orderItems.variantLabelSnapshot,
    })
    .from(orderItems)
    .where(and(eq(orderItems.orderId, shipment.orderId), eq(orderItems.sellerId, seller.id)))
    .orderBy(asc(orderItems.id));

  const to = order.shipTo;
  const isMock = shipment.carrier === "mock";

  return (
    <main className="bg-paper text-ink mx-auto max-w-[640px] px-6 py-10 print:py-0">
      {/* Screen-only controls; hidden when printing. */}
      <div className="mb-6 flex items-center justify-between print:hidden">
        <a
          href={`/seller/orders/${order.orderNumber}`}
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          ← Back to order
        </a>
        <PrintButton />
      </div>

      {isMock && (
        <p className="border-amber/40 bg-amber-l/30 text-body-sm text-ink mb-6 rounded-card border px-4 py-3 print:hidden">
          Test mode — this is a packing slip you can print and tape to the box. When live carriers
          are switched on, the real courier label replaces it automatically.
        </p>
      )}

      <div className="border-ink rounded-card border-2 p-6">
        <div className="border-ink mb-4 flex items-baseline justify-between border-b pb-4">
          <span className="font-serif text-[28px] leading-none tracking-[-1px]">haat</span>
          <span className="text-label text-stone uppercase tracking-[2px]">Shipping label</span>
        </div>

        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-label text-stone uppercase tracking-[1.5px] mb-1">From</p>
            <p className="text-body text-ink font-medium">{seller.businessName ?? "haat seller"}</p>
            <p className="text-body-sm text-stone">
              {[seller.city, seller.state].filter(Boolean).join(", ") || "India"}
              {seller.pincode ? ` — ${seller.pincode}` : ""}
            </p>
            <p className="text-body-sm text-stone">India</p>
          </div>
          <div>
            <p className="text-label text-stone uppercase tracking-[1.5px] mb-1">Ship to</p>
            <p className="text-body text-ink font-medium">{to.fullName}</p>
            <p className="text-body-sm text-stone">{to.line1}</p>
            {to.line2 && <p className="text-body-sm text-stone">{to.line2}</p>}
            <p className="text-body-sm text-stone">
              {to.city}, {to.region} {to.postalCode}
            </p>
            <p className="text-body-sm text-ink font-medium">
              {to.country === "OTHER" ? (to.countryName ?? "Other") : to.country}
            </p>
          </div>
        </div>

        <div className="border-ink mt-4 grid grid-cols-3 gap-4 border-t pt-4 text-center">
          <div>
            <p className="text-label text-stone uppercase tracking-[1.5px]">Order</p>
            <p className="text-body font-mono">{order.orderNumber}</p>
          </div>
          <div>
            <p className="text-label text-stone uppercase tracking-[1.5px]">Carrier</p>
            <p className="text-body">{prettyCarrier(shipment.carrier)}</p>
          </div>
          <div>
            <p className="text-label text-stone uppercase tracking-[1.5px]">Weight</p>
            <p className="text-body font-mono">{shipment.totalWeightG} g</p>
          </div>
        </div>

        {shipment.awb && (
          <div className="border-ink mt-4 border-t pt-4 text-center">
            <p className="text-label text-stone uppercase tracking-[1.5px] mb-1">Tracking (AWB)</p>
            <p className="font-mono text-[22px] tracking-[2px]">{shipment.awb}</p>
          </div>
        )}

        <div className="border-mist mt-4 border-t pt-4">
          <p className="text-label text-stone uppercase tracking-[1.5px] mb-2">Contents</p>
          <ul className="flex flex-col gap-1">
            {items.map((it) => (
              <li key={it.id} className="text-body-sm flex justify-between gap-3">
                <span className="text-ink">
                  {it.titleSnapshot}
                  {it.variantLabelSnapshot ? ` · ${it.variantLabelSnapshot}` : ""}
                </span>
                <span className="text-stone tabular-nums shrink-0">× {it.qty}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-caption text-stone mt-6 text-center">
          Made in India · shipped with haat · keep this slip with the parcel
        </p>
      </div>
    </main>
  );
}
