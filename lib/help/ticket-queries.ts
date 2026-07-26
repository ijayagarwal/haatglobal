import "server-only";

/**
 * Buyer/seller-facing support ticket reads.
 *
 * Every query is scoped to the caller's own userId — the ticket id in a URL
 * is never enough on its own. Guest tickets (userId null) are unreachable
 * here by construction: they have no account to read them from, so those
 * people get the answer in the reply email instead.
 */

import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { supportMessages, supportTickets } from "@/lib/db/schema";

export type UserTicketRow = {
  id: string;
  subject: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  createdAt: Date;
  updatedAt: Date;
};

export type UserTicketMessage = {
  id: string;
  author: "user" | "admin" | "ai";
  body: string;
  createdAt: Date;
};

export type UserTicketThread = UserTicketRow & {
  messages: UserTicketMessage[];
};

/** Every ticket this user opened, newest activity first. */
export async function listTicketsForUser(userId: string): Promise<UserTicketRow[]> {
  return db
    .select({
      id: supportTickets.id,
      subject: supportTickets.subject,
      status: supportTickets.status,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
    })
    .from(supportTickets)
    .where(eq(supportTickets.userId, userId))
    .orderBy(desc(supportTickets.updatedAt));
}

/**
 * One ticket + its full thread, or null when it isn't this user's. The
 * ownership predicate is part of the WHERE, not a post-hoc check.
 */
export async function loadTicketThreadForUser(
  userId: string,
  ticketId: string,
): Promise<UserTicketThread | null> {
  const [ticket] = await db
    .select({
      id: supportTickets.id,
      subject: supportTickets.subject,
      status: supportTickets.status,
      createdAt: supportTickets.createdAt,
      updatedAt: supportTickets.updatedAt,
    })
    .from(supportTickets)
    .where(and(eq(supportTickets.id, ticketId), eq(supportTickets.userId, userId)))
    .limit(1);
  if (!ticket) return null;

  const messages = await db
    .select({
      id: supportMessages.id,
      author: supportMessages.author,
      body: supportMessages.body,
      createdAt: supportMessages.createdAt,
    })
    .from(supportMessages)
    .where(eq(supportMessages.ticketId, ticket.id))
    .orderBy(asc(supportMessages.createdAt));

  return { ...ticket, messages };
}
