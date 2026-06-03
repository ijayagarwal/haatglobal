import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { type SlaBucket, slaLabel, supportSlaBucket } from "@/lib/admin/queue-sla";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { supportMessages, supportTickets, users } from "@/lib/db/schema";
import { assignTicketToMe } from "@/lib/help/ticket-actions";
import { formatDate } from "@/lib/i18n/format";

export const metadata = {
  title: "Support — Admin",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

type StatusFilter = "all" | "open" | "in_progress" | "resolved" | "closed";

/**
 * /admin/support — Plan P5.C084.
 *
 * Admin ticket queue. Filterable by status; default view shows
 * the open + in_progress backlog so admins triage what needs
 * action first. Per-row excerpt comes from the first user message
 * so the admin can scan without clicking each ticket.
 */
export default async function AdminSupportPage({ searchParams }: { searchParams: SearchParams }) {
  const me = await requireAdmin("/admin/support");

  const raw = await searchParams;
  const statusParam = typeof raw.status === "string" ? raw.status : "";
  const status: StatusFilter = isStatusFilter(statusParam) ? statusParam : "all";

  // Latest user message body per ticket — single round-trip via
  // DISTINCT ON.
  const tickets = await db
    .select({
      id: supportTickets.id,
      subject: supportTickets.subject,
      status: supportTickets.status,
      tags: supportTickets.tags,
      email: supportTickets.email,
      name: supportTickets.name,
      createdAt: supportTickets.createdAt,
      assignedToUserId: supportTickets.assignedToUserId,
      assignedToName: users.name,
      firstMessageBody: sql<string>`(
        SELECT ${supportMessages.body}
        FROM ${supportMessages}
        WHERE ${supportMessages.ticketId} = ${supportTickets.id}
        ORDER BY ${supportMessages.createdAt} ASC
        LIMIT 1
      )`,
    })
    .from(supportTickets)
    .leftJoin(users, eq(users.id, supportTickets.assignedToUserId))
    .where(
      status === "all"
        ? sql`${supportTickets.status} IN ('open', 'in_progress', 'resolved', 'closed')`
        : eq(supportTickets.status, status),
    )
    .orderBy(desc(supportTickets.createdAt));

  return (
    <main className="mx-auto max-w-[1200px] px-6 py-10 md:px-8 md:py-14">
      <header className="mb-8">
        <p className="text-label text-stone mb-2 uppercase tracking-[2px]">Admin</p>
        <h1 className="font-serif text-h1">Support queue</h1>
      </header>

      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Status">
        {(["all", "open", "in_progress", "resolved", "closed"] as const).map((s) => (
          <Link
            key={s}
            href={s === "all" ? "/admin/support" : `/admin/support?status=${s}`}
            className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
              status === s
                ? "bg-ink text-paper border-ink"
                : "border-mist bg-paper text-ink hover:border-ink"
            }`}
          >
            {labelFor(s)}
          </Link>
        ))}
      </nav>

      {tickets.length === 0 ? (
        <Card>
          <EmptyState
            title="No tickets in this view."
            description="Try a different status filter."
          />
        </Card>
      ) : (
        <Card inset="none">
          <ul className="divide-mist flex flex-col divide-y">
            {tickets.map((t) => {
              const showSla = t.status === "open" || t.status === "in_progress";
              const bucket = showSla ? supportSlaBucket(t.createdAt) : null;
              return (
                <li
                  key={t.id}
                  className="flex flex-col gap-2 p-5 md:flex-row md:items-start md:gap-4"
                >
                  <Link
                    href={`/admin/support/${t.id}`}
                    className="hover:bg-bone/40 -m-2 flex min-w-0 flex-1 flex-col p-2"
                  >
                    <div className="mb-1 flex flex-wrap items-baseline gap-2">
                      <h2 className="font-serif text-h4 text-ink">{t.subject}</h2>
                      <StatusPill status={t.status} />
                      {bucket && <SlaPill bucket={bucket} createdAt={t.createdAt} />}
                      {t.tags.map((tag) => (
                        <span
                          key={tag}
                          className="border-mist text-caption text-stone rounded-full border bg-bone-d/40 px-2 py-0.5"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="text-body-sm text-ink/80 line-clamp-2 leading-relaxed">
                      {t.firstMessageBody}
                    </p>
                    <p className="text-caption text-stone mt-1">
                      {t.name ?? t.email} · {formatDate(t.createdAt)}
                      {t.assignedToName && ` · assigned to ${t.assignedToName}`}
                    </p>
                  </Link>
                  {t.assignedToUserId !== me.id && (
                    <form action={assignTicketToMe} className="shrink-0">
                      <input type="hidden" name="ticketId" value={t.id} />
                      <button
                        type="submit"
                        className="border-mist text-body-sm text-ink hover:border-ink whitespace-nowrap rounded-card border bg-paper px-3 py-1.5 transition-colors"
                      >
                        Take it
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </main>
  );
}

function isStatusFilter(s: string): s is StatusFilter {
  return s === "all" || s === "open" || s === "in_progress" || s === "resolved" || s === "closed";
}

function labelFor(s: StatusFilter): string {
  if (s === "all") return "All";
  if (s === "open") return "Open";
  if (s === "in_progress") return "In progress";
  if (s === "resolved") return "Resolved";
  return "Closed";
}

function SlaPill({ bucket, createdAt }: { bucket: SlaBucket; createdAt: Date }) {
  const classes =
    bucket === "fresh"
      ? "bg-sage/15 text-sage border border-sage/40"
      : bucket === "soon"
        ? "bg-amber/15 text-amber border border-amber/40"
        : "bg-madder/15 text-madder border border-madder/40";
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {slaLabel(createdAt)}
    </span>
  );
}

function StatusPill({ status }: { status: "open" | "in_progress" | "resolved" | "closed" }) {
  const map: Record<typeof status, { label: string; classes: string }> = {
    open: { label: "Open", classes: "bg-amber/15 text-amber border border-amber/40" },
    in_progress: { label: "In progress", classes: "bg-sage/15 text-sage border border-sage/40" },
    resolved: { label: "Resolved", classes: "bg-sage text-paper" },
    closed: { label: "Closed", classes: "bg-mist/40 text-stone" },
  };
  const { label, classes } = map[status];
  return (
    <span className={`text-caption inline-flex items-center rounded-full px-2 py-0.5 ${classes}`}>
      {label}
    </span>
  );
}
