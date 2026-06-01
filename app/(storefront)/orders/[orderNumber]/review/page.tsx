import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orderItems, orders, products, reviews, shipments } from "@/lib/db/schema";
import { ReviewForm } from "./ReviewForm";

export const metadata = {
  title: "Leave a review",
  robots: { index: false, follow: false },
};

/**
 * /orders/[orderNumber]/review — Plan P5.C002.
 *
 * Lists every delivered line on the order, with the review form for
 * each (one form per line; spec calls for per-item reviews, not
 * per-order). Already-reviewed lines show the prior review with an
 * "Edit" affordance (the submit action upserts via the unique
 * index on (orderItemId, userId)).
 *
 * Auth: requireUser — the submit server action does the per-order
 * ownership check, but a non-logged-in caller doesn't even get the
 * form rendered.
 */
export default async function OrderReviewPage({
  params,
}: {
  params: Promise<{ orderNumber: string }>;
}) {
  const { orderNumber } = await params;
  const profile = await requireUser(`/orders/${orderNumber}/review`);

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      userId: orders.userId,
      buyerEmail: orders.buyerEmail,
    })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();

  // Ownership: signed-in user matches OR (guest order with matching email)
  const owns =
    (order.userId && order.userId === profile.id) ||
    (!order.userId && profile.email === order.buyerEmail);
  if (!owns) notFound();

  const lines = await db
    .select({
      orderItemId: orderItems.id,
      qty: orderItems.qty,
      titleSnapshot: orderItems.titleSnapshot,
      variantLabelSnapshot: orderItems.variantLabelSnapshot,
      photoUrlSnapshot: orderItems.photoUrlSnapshot,
      productSlug: products.slug,
      productId: products.id,
      sellerId: orderItems.sellerId,
      shipmentStatus: shipments.status,
    })
    .from(orderItems)
    .leftJoin(products, eq(products.id, orderItems.productId))
    .leftJoin(
      shipments,
      and(eq(shipments.orderId, orders.id), eq(shipments.sellerId, orderItems.sellerId)),
    )
    .where(eq(orderItems.orderId, order.id))
    .orderBy(asc(orderItems.id));

  // Existing reviews by this user on this order's lines.
  const existing = await db
    .select({
      orderItemId: reviews.orderItemId,
      rating: reviews.rating,
      title: reviews.title,
      body: reviews.body,
      status: reviews.status,
      anonymous: reviews.anonymous,
    })
    .from(reviews)
    .where(and(eq(reviews.orderId, order.id), eq(reviews.userId, profile.id)));
  const existingByItem = new Map(existing.map((r) => [r.orderItemId, r]));

  const deliverable = lines.filter((l) => l.shipmentStatus === "delivered" && l.productId);

  return (
    <main className="mx-auto max-w-[680px] px-6 py-12 md:px-8 md:py-16">
      <Link
        href={`/orders/${order.orderNumber}`}
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to order
      </Link>

      <header className="mb-8">
        <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Share the story</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          How was it?
        </h1>
        <p className="text-body text-stone mt-3">
          One short note per piece. Honest is helpful — both your high notes and your quibbles. We
          moderate for spam + abuse, never for tone.
        </p>
        <p className="text-caption text-stone mt-3 font-mono">Order {order.orderNumber}</p>
      </header>

      {deliverable.length === 0 ? (
        <p className="text-body text-stone">
          Reviews unlock once a line lands at your door. Track this order's progress on the order
          page — we'll email you when it's time to weigh in.
        </p>
      ) : (
        <ul className="flex flex-col gap-8">
          {deliverable.map((line) => (
            <li key={line.orderItemId}>
              <ReviewForm
                orderNumber={order.orderNumber}
                orderItemId={line.orderItemId}
                titleSnapshot={line.titleSnapshot}
                variantLabelSnapshot={line.variantLabelSnapshot}
                photoUrlSnapshot={line.photoUrlSnapshot}
                existing={existingByItem.get(line.orderItemId)}
              />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
