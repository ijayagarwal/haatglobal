import Link from "next/link";
import { notFound } from "next/navigation";
import { TicketFollowUpForm } from "@/components/buyer/account/TicketFollowUpForm";
import { TicketStatusPill } from "@/components/buyer/account/TicketStatusPill";
import { requireUser } from "@/lib/auth/session";
import { loadTicketThreadForUser, type UserTicketMessage } from "@/lib/help/ticket-queries";
import { formatDate } from "@/lib/i18n/format";

type Params = Promise<{ ticketId: string }>;

/** Date + time — threads need the clock, not just the day. */
const STAMP: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "short" };

export const metadata = { title: "Your support ticket" };

/**
 * /account/support/[ticketId] — one thread, in order, with a reply box.
 *
 * The ownership check lives in the query (userId is part of the WHERE), so a
 * foreign or missing id both land on the same 404 — we never confirm that
 * someone else's ticket exists.
 */
export default async function AccountSupportThreadPage({ params }: { params: Params }) {
  const { ticketId } = await params;
  const profile = await requireUser(`/account/support/${ticketId}`);
  const thread = await loadTicketThreadForUser(profile.id, ticketId);
  if (!thread) notFound();

  const closed = thread.status === "closed";

  return (
    <div>
      <p className="text-caption text-stone mb-4">
        <Link href="/account/support" className="underline-offset-4 hover:underline">
          ← All tickets
        </Link>
      </p>

      <header className="border-mist mb-8 border-b pb-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-serif text-h2 text-ink leading-tight">{thread.subject}</h2>
          <TicketStatusPill status={thread.status} />
        </div>
        <p className="text-caption text-stone">Opened {formatDate(thread.createdAt, STAMP)}</p>
      </header>

      <ol className="mb-10 flex flex-col gap-4">
        {thread.messages.map((m) => (
          <li key={m.id}>
            <MessageBubble message={m} />
          </li>
        ))}
      </ol>

      {closed ? (
        <div className="border-mist bg-bone-d/40 rounded-card border p-5">
          <p className="text-body-sm text-stone">
            This ticket is closed. If it's come up again,{" "}
            <Link href="/help/contact" className="text-ink underline underline-offset-4">
              open a new one
            </Link>{" "}
            and reference this subject — we'll pick up the history.
          </p>
        </div>
      ) : (
        <TicketFollowUpForm ticketId={thread.id} />
      )}
    </div>
  );
}

function MessageBubble({ message }: { message: UserTicketMessage }) {
  const fromUs = message.author !== "user";
  return (
    <article
      className={
        fromUs
          ? "border-mist bg-paper rounded-card border p-5"
          : "border-mist bg-bone-d/40 rounded-card border p-5"
      }
    >
      <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
        {fromUs ? "haat support" : "You"}
        <span className="text-stone/60 normal-case tracking-normal">
          {" · "}
          {formatDate(message.createdAt, STAMP)}
        </span>
      </p>
      <p className="text-body text-ink whitespace-pre-line leading-relaxed break-words">
        {message.body}
      </p>
    </article>
  );
}
