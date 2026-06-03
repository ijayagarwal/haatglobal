/**
 * Pure support-ticket lifecycle helpers — Plan P5.C085.
 *
 * Kept separate from ticket-actions.ts ("use server") so tests +
 * non-server-only callers can import without dragging the action
 * surface in. "use server" files may only export async functions
 * (Turbopack enforces this); pure transitions like this one must
 * live elsewhere.
 */

import type { SupportTicket } from "@/lib/db/schema";

export type TicketStatus = SupportTicket["status"];

/**
 * Decide the status of a ticket after an admin reply lands.
 *   • open       → in_progress (first reply)
 *   • in_progress → in_progress (subsequent replies)
 *   • resolved / closed → unchanged (an admin replying on a
 *     resolved ticket adds context but doesn't reopen)
 */
export function nextStatusAfterAdminReply(ticket: Pick<SupportTicket, "status">): TicketStatus {
  if (ticket.status === "open") return "in_progress";
  if (ticket.status === "closed" || ticket.status === "resolved") return ticket.status;
  return "in_progress";
}
