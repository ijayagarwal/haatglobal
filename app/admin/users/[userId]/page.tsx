import { count, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { restoreUser, softDeleteUser } from "@/lib/admin/user-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { orders, reviews, supportTickets, users } from "@/lib/db/schema";
import { formatDate } from "@/lib/i18n/format";

export const metadata = {
  title: "User — Admin",
  robots: { index: false, follow: false },
};

type Params = Promise<{ userId: string }>;

/**
 * /admin/users/[userId] — Plan P6.C004.
 *
 * Single user record + related-entity counts (orders placed,
 * reviews written, support tickets opened) + GDPR soft-delete /
 * restore controls. Hard-delete happens automatically 90 days
 * after the soft-delete (see lib/admin/user-hard-delete-cron.ts).
 */
export default async function AdminUserDetailPage({ params }: { params: Params }) {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/users");
  const { userId } = await params;

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) notFound();

  const [[ordersCount], [reviewsCount], [ticketsCount]] = await Promise.all([
    db.select({ n: count() }).from(orders).where(eq(orders.userId, user.id)),
    db.select({ n: count() }).from(reviews).where(eq(reviews.userId, user.id)),
    db.select({ n: count() }).from(supportTickets).where(eq(supportTickets.userId, user.id)),
  ]);

  const deletedAt = user.deletedAt;
  const isDeleted = deletedAt !== null;
  const daysUntilHardDelete = deletedAt
    ? Math.max(0, 90 - Math.floor((Date.now() - deletedAt.getTime()) / (24 * 60 * 60 * 1000)))
    : null;

  return (
    <div>
      <Link
        href="/admin/users"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← All users
      </Link>

      <header className="mb-6">
        <p className="text-label text-stone uppercase tracking-[2px]">User</p>
        <h1 className="font-serif text-h1 mt-1">
          {user.name ?? user.email ?? user.id.slice(0, 8)}
        </h1>
        <p className="text-body text-stone mt-2 font-mono">{user.email ?? "—"}</p>
      </header>

      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="font-serif text-h3 mb-4">Snapshot</h2>
          <dl className="grid grid-cols-2 gap-y-3 text-body-sm md:grid-cols-3">
            <Row label="Type" value={user.type} />
            <Row label="Country" value={user.countryCode ?? "—"} />
            <Row label="Locale" value={user.locale} />
            <Row label="Joined" value={formatDate(user.createdAt)} />
            <Row label="Marketing opt-in" value={user.marketingOptIn ? "Yes" : "No"} />
            <Row
              label="Status"
              value={isDeleted ? `Deleted ${formatDate(user.deletedAt as Date)}` : "Active"}
            />
          </dl>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-4">Activity</h2>
          <dl className="grid grid-cols-3 gap-y-3 text-body-sm">
            <Row label="Orders" value={String(Number(ordersCount?.n ?? 0))} />
            <Row label="Reviews" value={String(Number(reviewsCount?.n ?? 0))} />
            <Row label="Support tickets" value={String(Number(ticketsCount?.n ?? 0))} />
          </dl>
        </Card>

        <Card>
          <h2 className="font-serif text-h3 mb-2">GDPR delete</h2>
          {isDeleted ? (
            <div className="border-madder/40 bg-madder/5 rounded-card border p-4">
              <p className="text-body-sm text-ink">
                <span className="text-label text-madder uppercase tracking-[1.5px]">
                  Soft-deleted
                </span>{" "}
                · {formatDate(user.deletedAt as Date)}
              </p>
              <p className="text-body-sm text-stone mt-2">
                Hard-delete in {daysUntilHardDelete} {daysUntilHardDelete === 1 ? "day" : "days"}.
                Restoring before then puts the account back as-was.
              </p>
              <form action={restoreUser} className="mt-3">
                <input type="hidden" name="userId" value={user.id} />
                <button
                  type="submit"
                  className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-4 py-2 transition-colors"
                >
                  Restore account
                </button>
              </form>
            </div>
          ) : (
            <>
              <p className="text-body-sm text-stone mb-4">
                Marks the account as deleted. The user can't sign in; their PII is held for 90 days
                for legal hold, then the cron drops the row + cascades.
              </p>
              <form action={softDeleteUser} className="flex flex-col gap-3">
                <input type="hidden" name="userId" value={user.id} />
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
                    placeholder="e.g. DSR request received 2026-06-02, ticket SUP-1234"
                    className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
                  />
                </label>
                <button
                  type="submit"
                  className="border-madder text-madder text-body-sm hover:bg-madder hover:text-paper inline-flex items-center justify-center self-start rounded-card border px-4 py-2 font-medium transition-colors"
                >
                  Soft-delete account
                </button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body-sm text-ink mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
