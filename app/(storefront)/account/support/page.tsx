import Link from "next/link";
import { TicketStatusPill } from "@/components/buyer/account/TicketStatusPill";
import { requireUser } from "@/lib/auth/session";
import { listTicketsForUser } from "@/lib/help/ticket-queries";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "Your support tickets" };

/**
 * /account/support — the customer's side of the support desk.
 *
 * This is where the reply notification and the reply email both land. Until
 * it existed, an admin's answer had nowhere to be read: the notification
 * pointed at a route that 404'd and no mail went out at all.
 */
export default async function AccountSupportPage() {
  const profile = await requireUser("/account/support");
  const tickets = await listTicketsForUser(profile.id);

  if (tickets.length === 0) {
    return (
      <section className="border-mist rounded-card border bg-paper px-8 py-16 text-center">
        <h2 className="font-serif text-h3 mb-3">No tickets yet.</h2>
        <p className="text-body text-stone mx-auto mb-6 max-w-md leading-relaxed">
          Something gone sideways with an order, a payment, or a listing? Write to us and a person
          picks it up — usually within a business day.
        </p>
        <Link href="/help/contact" className="text-ink text-body-sm underline underline-offset-4">
          Contact support
        </Link>
      </section>
    );
  }

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-h2 text-ink leading-tight">Support</h2>
          <p className="text-body-sm text-stone mt-1">
            Your conversations with the team. Open one to read the reply or write back.
          </p>
        </div>
        <Link
          href="/help/contact"
          className="text-body-sm text-ink underline-offset-4 hover:underline"
        >
          New ticket →
        </Link>
      </header>

      <ul className="flex flex-col gap-3">
        {tickets.map((t) => (
          <li key={t.id}>
            <Link
              href={`/account/support/${t.id}`}
              className="border-mist bg-paper rounded-card hover:border-stone block border p-5 transition-colors"
            >
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="font-serif text-h4 text-ink">{t.subject}</h3>
                <TicketStatusPill status={t.status} />
              </div>
              <p className="text-caption text-stone">
                Opened {formatDate(t.createdAt)} · last activity {formatDate(t.updatedAt)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
