import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { cancelOrder, forceUpdateOrderStatus } from "@/lib/admin/order-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, orders, shipments } from "@/lib/db/schema";
import { formatCurrency, formatDate } from "@/lib/i18n/format";

export const metadata = {
  title: "Order — Admin",
  robots: { index: false, follow: false },
};

type Params = Promise<{ orderNumber: string }>;

/**
 * /admin/orders/[orderNumber] — Plan P6.C007.
 *
 * Full record + the two manual-intervention surfaces:
 *   • Cancel — sets status='cancelled' + audit-logs reason. Refunds
 *     stay separate (use /admin/refunds for the money side).
 *   • Force status — admin override when carrier webhooks missed
 *     a transition. Forward-only enums to keep accounting clean.
 */
export default async function AdminOrderDetailPage({ params }: { params: Params }) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/orders");
  const { orderNumber } = await params;

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();

  const [items, shipmentRows] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.createdAt)),
    db
      .select()
      .from(shipments)
      .where(eq(shipments.orderId, order.id))
      .orderBy(asc(shipments.createdAt)),
  ]);

  const terminal = order.status === "delivered" || order.status === "refunded";
  const cancellable = !terminal && order.status !== "cancelled";

  return (
    <div>
      <Link
        href="/admin/orders"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← All orders
      </Link>

      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-label text-stone uppercase tracking-[2px]">Order</p>
          <h1 className="font-mono text-h1 mt-1">{order.orderNumber}</h1>
          <p className="text-body text-stone mt-2">
            {order.buyerEmail} · placed {formatDate(order.placedAt)} ·{" "}
            {order.isSample ? "B2B $1 sample" : "Standard order"}
          </p>
        </div>
        <div className="text-end">
          <p className="font-serif text-h2 tabular-nums">
            {formatCurrency(order.totalMinor, order.currency, { fromMinor: true })}
          </p>
          <p className="text-caption text-stone uppercase tracking-[1.5px] mt-1">{order.status}</p>
        </div>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="font-serif text-h3 mb-4">Line items</h2>
          <ul className="divide-mist flex flex-col divide-y">
            {items.map((it) => (
              <li key={it.id} className="flex items-baseline justify-between gap-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-body text-ink">{it.titleSnapshot}</p>
                  {it.variantLabelSnapshot && (
                    <p className="text-caption text-stone">{it.variantLabelSnapshot}</p>
                  )}
                </div>
                <p className="text-body-sm text-stone tabular-nums">×{it.qty}</p>
                <p className="font-serif text-h4 tabular-nums">
                  {formatCurrency(it.lineSubtotalMinor, order.currency, { fromMinor: true })}
                </p>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-4">Shipments</h2>
          {shipmentRows.length === 0 ? (
            <p className="text-body-sm text-stone">No shipments yet.</p>
          ) : (
            <ul className="divide-mist flex flex-col divide-y">
              {shipmentRows.map((s) => (
                <li key={s.id} className="flex items-baseline justify-between gap-4 py-3">
                  <div>
                    <p className="text-body text-ink">
                      {s.carrier.toUpperCase()} · {s.status}
                    </p>
                    {s.awb && <p className="text-caption text-stone font-mono">AWB {s.awb}</p>}
                  </div>
                  <p className="text-caption text-stone">
                    {s.deliveredAt
                      ? `delivered ${formatDate(s.deliveredAt)}`
                      : s.shippedAt
                        ? `shipped ${formatDate(s.shippedAt)}`
                        : "—"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">Force status</h2>
          <p className="text-body-sm text-stone mb-4">
            Use only when the carrier webhook missed a transition. Forward-only — accounting depends
            on monotonic order status.
          </p>
          <form action={forceUpdateOrderStatus} className="flex flex-col gap-3">
            <input type="hidden" name="orderNumber" value={order.orderNumber} />
            <label className="block">
              <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                Force to
              </span>
              <select
                name="status"
                defaultValue={order.status === "pending" ? "paid" : order.status}
                className="border-mist bg-paper focus:border-ink text-body w-full max-w-xs rounded-card border px-3 py-2 outline-none"
              >
                <option value="paid">Paid</option>
                <option value="processing">Processing</option>
                <option value="shipped">Shipped</option>
                <option value="delivered">Delivered</option>
              </select>
            </label>
            <label className="block">
              <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                Reason (audit-logged)
              </span>
              <textarea
                name="reason"
                required
                minLength={8}
                maxLength={500}
                rows={3}
                placeholder="e.g. DHL webhook never fired but tracking shows delivered."
                className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
              />
            </label>
            <button
              type="submit"
              className="bg-ink text-paper text-body-sm hover:bg-ink/90 inline-flex items-center justify-center self-start rounded-card px-4 py-2 font-medium transition-colors"
            >
              Force status
            </button>
          </form>
        </Card>

        {cancellable && (
          <Card>
            <h2 className="font-serif text-h3 mb-2">Cancel order</h2>
            <p className="text-body-sm text-stone mb-4">
              Sets status='cancelled' + audit-logs the reason. Doesn't refund automatically — use
              the Refunds queue for the money side.
            </p>
            <form action={cancelOrder} className="flex flex-col gap-3">
              <input type="hidden" name="orderNumber" value={order.orderNumber} />
              <label className="block">
                <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
                  Reason (audit-logged)
                </span>
                <textarea
                  name="reason"
                  required
                  minLength={8}
                  maxLength={500}
                  rows={3}
                  placeholder="e.g. Buyer requested cancellation, seller agreed via support ticket."
                  className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                />
              </label>
              <button
                type="submit"
                className="border-madder text-madder text-body-sm hover:bg-madder hover:text-paper inline-flex items-center justify-center self-start rounded-card border px-4 py-2 font-medium transition-colors"
              >
                Cancel order
              </button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
