import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatDate } from "@/lib/i18n/format";
import type { AttentionItem } from "@/lib/seller/attention";

/**
 * <AttentionList /> — the dashboard "needs your attention" section.
 *
 * Renders one row per item when there are any; an EmptyState with the
 * brand-voice "All caught up. Time for chai." line when there aren't.
 * Server component — no interactivity. Each row links to wherever the
 * seller actually fixes the thing.
 */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return (
      <Card>
        <EmptyState
          title="All caught up. Time for chai."
          description="When an order needs packing or a review needs a reply, it'll show up here."
          action={
            <Link href="/seller/listings/new" className="text-ink underline underline-offset-4">
              Add a product →
            </Link>
          }
        />
      </Card>
    );
  }

  return (
    <Card>
      <ul className="divide-mist -mx-6 divide-y">
        {items.map((item) => (
          <li key={key(item)} className="flex items-center justify-between gap-4 px-6 py-4">
            <Row item={item} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Row({ item }: { item: AttentionItem }) {
  switch (item.kind) {
    case "late_pack":
      return (
        <>
          <div>
            <p className="text-body text-ink">Order #{item.orderNumber} needs packing</p>
            <p className="text-caption text-stone mt-0.5">
              Pack-by: {formatDate(item.due)} · running late
            </p>
          </div>
          <Link
            href={item.sellerActionUrl}
            className="text-body-sm text-ink shrink-0 underline-offset-4 hover:underline"
          >
            Pack now →
          </Link>
        </>
      );

    case "open_review":
      return (
        <>
          <div>
            <p className="text-body text-ink">A {item.rating}★ review is waiting for a reply</p>
            <p className="text-caption text-stone mt-0.5">{item.productTitle}</p>
          </div>
          <Link
            href={`/seller/orders?review=${item.reviewId}`}
            className="text-body-sm text-ink shrink-0 underline-offset-4 hover:underline"
          >
            Reply →
          </Link>
        </>
      );

    case "stale_story":
      return (
        <>
          <div>
            <p className="text-body text-ink">Your story hasn't been updated in a while</p>
            <p className="text-caption text-stone mt-0.5">
              Last touched {formatDate(item.lastUpdatedAt)} — keeps the page fresh for buyers.
            </p>
          </div>
          <Link
            href="/seller/settings/story"
            className="text-body-sm text-ink shrink-0 underline-offset-4 hover:underline"
          >
            Update →
          </Link>
        </>
      );
  }
}

function key(item: AttentionItem): string {
  switch (item.kind) {
    case "late_pack":
      return `late_pack:${item.orderNumber}`;
    case "open_review":
      return `open_review:${item.reviewId}`;
    case "stale_story":
      return `stale_story:${item.sellerId}`;
  }
}
