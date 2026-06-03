import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { supportMessages, supportTickets, users } from "@/lib/db/schema";
import { assignTicketToMe } from "@/lib/help/ticket-actions";
import { formatDate } from "@/lib/i18n/format";
import { ReplyForm } from "./ReplyForm";
import { StatusForm } from "./StatusForm";

export const metadata = {
  title: "Ticket — Admin",
  robots: { index: false, follow: false },
};

type Params = Promise<{ ticketId: string }>;

/**
 * /admin/support/[ticketId] — Plan P5.C084.
 *
 * Threaded view: every message in chronological order with the
 * author label (user / admin / ai), then the admin's reply form +
 * status control at the bottom.
 */
export default async function AdminTicketDetailPage({ params }: { params: Params }) {
  const { ticketId } = await params;
  const me = await requireAdmin(`/admin/support/${ticketId}`);

  const [ticket] = await db
    .select({
      id: supportTickets.id,
      subject: supportTickets.subject,
      status: supportTickets.status,
      email: supportTickets.email,
      name: supportTickets.name,
      tags: supportTickets.tags,
      createdAt: supportTickets.createdAt,
      firstResponseAt: supportTickets.firstResponseAt,
      resolvedAt: supportTickets.resolvedAt,
      assignedToUserId: supportTickets.assignedToUserId,
      assignedToName: users.name,
    })
    .from(supportTickets)
    .leftJoin(users, eq(users.id, supportTickets.assignedToUserId))
    .where(eq(supportTickets.id, ticketId))
    .limit(1);
  if (!ticket) notFound();

  const messages = await db
    .select({
      id: supportMessages.id,
      author: supportMessages.author,
      body: supportMessages.body,
      createdAt: supportMessages.createdAt,
      authorName: users.name,
    })
    .from(supportMessages)
    .leftJoin(users, eq(users.id, supportMessages.authorUserId))
    .where(eq(supportMessages.ticketId, ticket.id))
    .orderBy(asc(supportMessages.createdAt));

  return (
    <main className="mx-auto max-w-[960px] px-6 py-10 md:px-8 md:py-14">
      <Link
        href="/admin/support"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Queue
      </Link>

      <header className="mb-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">
            Ticket {ticket.id.slice(0, 8).toUpperCase()}
          </p>
          <h1 className="font-serif text-h1">{ticket.subject}</h1>
          <p className="text-body-sm text-stone mt-1">
            From {ticket.name ?? ticket.email} ({ticket.email}) · opened{" "}
            {formatDate(ticket.createdAt)}
            {ticket.firstResponseAt && ` · first reply ${formatDate(ticket.firstResponseAt)}`}
          </p>
          {ticket.tags.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-2">
              {ticket.tags.map((t) => (
                <span
                  key={t}
                  className="border-mist text-caption text-stone rounded-full border bg-bone-d/40 px-2 py-0.5"
                >
                  {t}
                </span>
              ))}
            </p>
          )}
          <p className="text-body-sm text-stone mt-2">
            {ticket.assignedToUserId
              ? `Assigned to ${ticket.assignedToName ?? "another admin"}`
              : "Unassigned"}
            {ticket.assignedToUserId !== me.id && (
              <form action={assignTicketToMe} className="ms-3 inline">
                <input type="hidden" name="ticketId" value={ticket.id} />
                <button
                  type="submit"
                  className="text-body-sm text-ink underline-offset-4 hover:underline"
                >
                  Take it
                </button>
              </form>
            )}
          </p>
        </div>
        <StatusForm ticketId={ticket.id} status={ticket.status} />
      </header>

      <Card className="mb-6">
        <h2 className="font-serif text-h3 mb-4">Thread</h2>
        <ol className="flex flex-col gap-4">
          {messages.map((m) => (
            <li
              key={m.id}
              className={`border-mist rounded-card border p-4 ${
                m.author === "admin" ? "bg-bone-d/40" : m.author === "ai" ? "bg-sage/5" : "bg-paper"
              }`}
            >
              <header className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-label text-stone uppercase tracking-[1.5px]">
                  {labelForAuthor(m.author)}
                  {m.authorName && m.author === "admin" && ` · ${m.authorName}`}
                </p>
                <p className="text-caption text-stone">{formatDate(m.createdAt)}</p>
              </header>
              <p className="text-body text-ink whitespace-pre-line leading-relaxed">{m.body}</p>
            </li>
          ))}
        </ol>
      </Card>

      <Card>
        <h2 className="font-serif text-h3 mb-4">Reply</h2>
        <ReplyForm ticketId={ticket.id} />
      </Card>
    </main>
  );
}

function labelForAuthor(a: "user" | "admin" | "ai"): string {
  if (a === "admin") return "Admin";
  if (a === "ai") return "AI suggestion";
  return "User";
}
