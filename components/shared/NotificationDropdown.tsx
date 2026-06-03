"use client";

import { Bell } from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import type { Notification } from "@/lib/db/schema";
import { markAllNotificationsRead, markNotificationReadAndGo } from "@/lib/notifications/actions";

/**
 * Bell button + dropdown panel — Plan P5.C087-088.
 *
 * Bell carries the unread badge. Click toggles the panel; each
 * row submits markNotificationReadAndGo as a form (so the row
 * navigates AND marks itself read in one server roundtrip). The
 * "Mark all read" button at the top runs markAllNotificationsRead.
 */
export function NotificationDropdown({
  items,
  unread,
  viewAllHref,
}: {
  items: Notification[];
  unread: number;
  viewAllHref: string;
}) {
  const [open, setOpen] = useState(false);
  const visibleUnread = Math.min(unread, 99);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Notifications (${unread} unread)`}
        aria-expanded={open}
        className="text-paper/80 hover:text-paper hover:bg-paper/10 relative rounded-input p-2"
      >
        <Bell size={20} weight="regular" />
        {visibleUnread > 0 && (
          <span className="bg-madder text-paper absolute -end-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-medium leading-none">
            {visibleUnread}
          </span>
        )}
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="border-mist bg-paper text-ink absolute end-0 z-50 mt-2 w-[360px] overflow-hidden rounded-card border shadow-xl">
            <header className="border-mist flex items-baseline justify-between border-b px-4 py-3">
              <p className="font-serif text-h4">Notifications</p>
              {unread > 0 && (
                <form action={markAllNotificationsRead}>
                  <button
                    type="submit"
                    className="text-caption text-stone hover:text-ink underline-offset-2 hover:underline"
                  >
                    Mark all read
                  </button>
                </form>
              )}
            </header>

            {items.length === 0 ? (
              <div className="px-4 py-6 text-center">
                <p className="text-body-sm text-stone">No notifications yet.</p>
              </div>
            ) : (
              <ul className="divide-mist divide-y">
                {items.map((n) => (
                  <li key={n.id} className={n.readAt ? "bg-paper" : "bg-sage/5"}>
                    <form action={markNotificationReadAndGo}>
                      <input type="hidden" name="id" value={n.id} />
                      <button
                        type="submit"
                        className="hover:bg-bone/40 block w-full px-4 py-3 text-start transition-colors"
                      >
                        <p className="text-body-sm text-ink font-medium leading-snug">
                          {!n.readAt && <span className="text-sage me-1">•</span>}
                          {n.title}
                        </p>
                        {n.body && (
                          <p className="text-caption text-stone mt-0.5 line-clamp-2">{n.body}</p>
                        )}
                        <p className="text-caption text-stone mt-1">
                          {formatRelative(n.createdAt)}
                        </p>
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}

            <footer className="border-mist border-t bg-bone-d/40 px-4 py-3">
              <Link
                href={viewAllHref}
                className="text-body-sm text-ink underline-offset-4 hover:underline"
                onClick={() => setOpen(false)}
              >
                View all →
              </Link>
            </footer>
          </div>
        </>
      )}
    </div>
  );
}

function formatRelative(createdAt: Date): string {
  const diffMs = Date.now() - new Date(createdAt).getTime();
  const mins = Math.floor(diffMs / (60 * 1000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(
    new Date(createdAt),
  );
}
