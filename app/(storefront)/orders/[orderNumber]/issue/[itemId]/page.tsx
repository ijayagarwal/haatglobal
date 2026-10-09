import { and, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db/client";
import { orderItems, orders, products } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { resolveOrderViewer } from "@/lib/orders/access-key";
import { IssueForm } from "./IssueForm";

export const metadata = {
  title: "Issue with order",
  robots: { index: false, follow: false },
};

/**
 * /orders/[orderNumber]/issue/[itemId] — Plan P4.C057.
 *
 * Per-item buyer-side surface for filing a refund or return request.
 * Server-renders the item snapshot + a Client form (`IssueForm`)
 * that posts to `submitRefundRequest`. The actual auto-routing
 * decision is made server-side; the buyer just picks a reason and
 * optionally attaches photos.
 */
export default async function OrderIssuePage({
  params,
  searchParams,
}: {
  params: Promise<{ orderNumber: string; itemId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ orderNumber, itemId }, sp] = await Promise.all([params, searchParams]);
  const key = typeof sp.k === "string" ? sp.k : null;

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      currency: orders.currency,
      userId: orders.userId,
      buyerEmail: orders.buyerEmail,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();
  // Same gate as the tracking page (lib/orders/access-key.ts).
  const { viewer, signedIn } = await resolveOrderViewer(order, key);
  if (!viewer) {
    if (!signedIn) {
      redirect(`/login?next=${encodeURIComponent(`/orders/${orderNumber}/issue/${itemId}`)}`);
    }
    notFound();
  }
  const keyQuery = viewer === "link" && key ? `?k=${encodeURIComponent(key)}` : "";

  const [item] = await db
    .select({
      id: orderItems.id,
      titleSnapshot: orderItems.titleSnapshot,
      photoUrlSnapshot: orderItems.photoUrlSnapshot,
      variantLabelSnapshot: orderItems.variantLabelSnapshot,
      qty: orderItems.qty,
      lineSubtotalMinor: orderItems.lineSubtotalMinor,
      productSlug: products.slug,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .where(and(eq(orderItems.id, itemId), eq(orderItems.orderId, order.id)))
    .limit(1);
  if (!item) notFound();

  return (
    <main className="mx-auto max-w-[640px] px-6 py-12 md:px-8 md:py-16">
      <Link
        href={`/orders/${order.orderNumber}${keyQuery}`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to order
      </Link>

      <header className="mb-8">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">We'll make it right</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          What went wrong?
        </h1>
        <p className="text-body text-stone mt-3">
          Tell us in your own words. For most issues we'll refund within 3 business days — no return
          needed.
        </p>
        <p className="text-caption text-stone mt-3 font-mono">Order {order.orderNumber}</p>
      </header>

      <section className="border-mist bg-paper rounded-card mb-6 border p-5">
        <div className="flex items-start gap-4">
          {item.photoUrlSnapshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.photoUrlSnapshot}
              alt=""
              className="border-mist h-20 w-20 flex-shrink-0 rounded border object-cover"
            />
          ) : (
            <div className="border-mist bg-bone-d h-20 w-20 flex-shrink-0 rounded border" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-serif text-h4 text-ink leading-snug">{item.titleSnapshot}</p>
            {item.variantLabelSnapshot && (
              <p className="text-body-sm text-stone mt-0.5">{item.variantLabelSnapshot}</p>
            )}
            <p className="text-caption text-stone mt-1">Qty {item.qty}</p>
          </div>
          <p className="text-ink font-serif text-h4 tabular-nums">
            {formatCurrency(Number(item.lineSubtotalMinor), order.currency, { fromMinor: true })}
          </p>
        </div>
      </section>

      <IssueForm
        orderNumber={order.orderNumber}
        orderItemId={item.id}
        accessKey={viewer === "link" ? key : null}
        trackingHref={`/orders/${order.orderNumber}${keyQuery}`}
      />
    </main>
  );
}
