import { Bell } from "@phosphor-icons/react/dist/ssr";
import { sql } from "drizzle-orm";
import Link from "next/link";
import { db } from "@/lib/db/client";
import { notifications } from "@/lib/db/schema";
import { loadRecentNotifications } from "@/lib/notifications/query";
import { NotificationDropdown } from "./NotificationDropdown";

/**
 * Bell + unread badge — Plan P5.C087.
 *
 * Server-rendered. The dropdown content (last 10) is also
 * server-rendered + handed to the client component via props.
 * The badge count uses an aggregate query so it's accurate even
 * when the dropdown list is at the cap.
 */
export async function NotificationBell({
  userId,
  href = "/seller/notifications",
}: {
  userId: string;
  /** Where the "View all" link in the dropdown footer points. */
  href?: string;
}) {
  const [recent, [countRow]] = await Promise.all([
    loadRecentNotifications(userId),
    db
      .select({ n: sql<number>`COUNT(*) FILTER (WHERE ${notifications.readAt} IS NULL)::int` })
      .from(notifications)
      .where(sql`${notifications.userId} = ${userId}`),
  ]);
  const unread = Number(countRow?.n ?? 0);

  if (recent.length === 0 && unread === 0) {
    // Empty state — just the icon, no popover affordance.
    return (
      <Link
        href={href}
        aria-label="Notifications"
        className="text-paper/80 hover:text-paper hover:bg-paper/10 rounded-input p-2"
      >
        <Bell size={20} weight="regular" />
      </Link>
    );
  }

  return <NotificationDropdown items={recent} unread={unread} viewAllHref={href} />;
}
