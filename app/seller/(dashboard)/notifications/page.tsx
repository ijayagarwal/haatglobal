import { desc, eq } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { notifications } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";
import { markAllNotificationsRead } from "@/lib/notifications/actions";

export const metadata = { title: "Notifications" };

/**
 * /seller/notifications — Plan P5.C087.
 *
 * Full list. The dropdown caps at 10; this page paginates… or
 * rather, at MVP shows the full history. Cap query at 200 to keep
 * the response bounded.
 */
export default async function SellerNotificationsPage() {
  const profile = await requireSeller("/seller/notifications");

  const items = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, profile.id))
    .orderBy(desc(notifications.createdAt))
    .limit(200);

  const unread = items.filter((n) => !n.readAt).length;

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="font-serif text-h1 mb-1">Notifications</h1>
          <p className="text-body text-stone">
            {unread === 0 ? "All caught up." : `${unread} ${unread === 1 ? "unread" : "unread"}.`}
          </p>
        </div>
        {unread > 0 && (
          <form action={markAllNotificationsRead}>
            <button
              type="submit"
              className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 font-medium transition-colors"
            >
              Mark all read
            </button>
          </form>
        )}
      </header>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            title="No notifications yet."
            description="Order, review, and RFQ updates appear here. Until then — quiet day."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {items.map((n) => (
              <li key={n.id} className={n.readAt ? "bg-paper" : "bg-sage/5"}>
                <Link
                  href={n.href}
                  className="hover:bg-bone/40 flex flex-col gap-1 p-5 transition-colors"
                >
                  <p className="text-body text-ink leading-snug">
                    {!n.readAt && <span className="text-sage me-1">•</span>}
                    {n.title}
                  </p>
                  {n.body && <p className="text-body-sm text-stone">{n.body}</p>}
                  <p className="text-caption text-stone mt-1">{formatDate(n.createdAt)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
