import { and, desc, eq, sql } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, orders, sellers, shipments } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Orders" };

/**
 * /seller/orders — Build Spec §10 S-04.
 *
 * Lists every order that contains at least one of this seller's lines,
 * newest first. The status pill renders per-seller from the *shipment*
 * row (not the order's order-level status) so a seller never sees
 * "delivered" because another seller's bundle landed.
 *
 * Pack + label + tracking-update actions wire in P4.C041-046; today's
 * surface is read-only with a clear "Awaiting pack" line on each row.
 *
 * Returns the brand-voice empty state for sellers who haven't received
 * an order yet — most of the catalogue right now.
 */
export default async function SellerOrdersPage() {
  const profile = await requireSeller("/seller/orders");
  const [seller] = await db
    .select({ id: sellers.id })
    .from(sellers)
    .where(eq(sellers.userId, profile.id))
    .limit(1);
  if (!seller) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-6">Orders</h1>
        <Card>
          <EmptyState
            title="Finish your signup first."
            description="The seller dashboard expects a completed seller profile."
          />
        </Card>
      </div>
    );
  }

  // Distinct orders that contain this seller's lines + per-order, per-seller
  // shipment + totals. We aggregate in SQL to keep the row count tight.
  const rows = await db
    .select({
      orderId: orders.id,
      orderNumber: orders.orderNumber,
      placedAt: orders.placedAt,
      buyerCountry: sql<string>`${orders.shipTo}->>'country'`,
      currency: orders.currency,
      shipmentStatus: shipments.status,
      shipmentEtaFrom: shipments.etaBusinessDaysFrom,
      shipmentEtaTo: shipments.etaBusinessDaysTo,
      sellerSubtotalMinor: sql<number>`SUM(${orderItems.lineSubtotalMinor})::bigint`,
      itemCount: sql<number>`SUM(${orderItems.qty})::int`,
    })
    .from(orders)
    .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
    .leftJoin(shipments, and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, seller.id)))
    .where(eq(orderItems.sellerId, seller.id))
    .groupBy(
      orders.id,
      orders.orderNumber,
      orders.placedAt,
      orders.shipTo,
      orders.currency,
      shipments.status,
      shipments.etaBusinessDaysFrom,
      shipments.etaBusinessDaysTo,
    )
    .orderBy(desc(orders.placedAt));

  return (
    <div>
      <h1 className="font-serif text-h1 mb-1">Orders</h1>
      <p className="text-body text-stone mb-8">
        Pack, print labels, and ship — pack flow + carrier integrations land in Phase 4. For now, a
        clean read-only view of what's come in.
      </p>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            title="No orders yet — that's about to change."
            description="When a buyer places an order, you'll pack, print a label, and ship — all from here."
          />
        </Card>
      ) : (
        <div className="border-mist bg-paper rounded-card overflow-hidden border">
          <table className="text-body-sm w-full">
            <thead className="bg-bone-d text-caption text-stone uppercase tracking-[1.5px]">
              <tr>
                <th className="px-4 py-3 text-start">Order</th>
                <th className="px-4 py-3 text-start">Placed</th>
                <th className="px-4 py-3 text-start">Ship to</th>
                <th className="px-4 py-3 text-start">Items</th>
                <th className="px-4 py-3 text-end">Your total</th>
                <th className="px-4 py-3 text-start">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.orderId} className="border-mist border-t">
                  <td className="px-4 py-3 font-mono">{r.orderNumber}</td>
                  <td className="px-4 py-3">{formatDate(r.placedAt)}</td>
                  <td className="px-4 py-3">{r.buyerCountry ?? "—"}</td>
                  <td className="px-4 py-3 tabular-nums">{r.itemCount}</td>
                  <td className="px-4 py-3 text-end tabular-nums">
                    {formatCurrency(Number(r.sellerSubtotalMinor), r.currency, {
                      fromMinor: true,
                    })}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={r.shipmentStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }: { status: string | null }) {
  if (!status) {
    return <span className="text-caption text-stone">—</span>;
  }
  const label = status.replace(/_/g, " ");
  const isDelivered = status === "delivered";
  const isShipped =
    status === "shipped" || status === "in_transit" || status === "out_for_delivery";
  const className = isDelivered
    ? "bg-sage-l text-sage"
    : isShipped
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
