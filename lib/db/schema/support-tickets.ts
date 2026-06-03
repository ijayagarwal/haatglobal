/**
 * support_tickets + support_messages — Plan P5.C082-084.
 *
 * One ticket per user-submitted contact form (or future inbound
 * email). The thread of messages on it (buyer → admin → buyer →
 * admin …) lives in support_messages, ordered by createdAt.
 *
 * Source enum: where the ticket came from. At MVP we only ship
 * 'contact_form' but the schema is forward-compat with 'email'
 * (Resend inbound webhook lands in Phase 6) and 'phone'.
 *
 * Status flow:
 *   open        → awaiting first admin reply
 *   in_progress → admin has replied, waiting on user (or vice versa)
 *   resolved    → admin closed it as answered
 *   closed      → cold-closed by SLA timeout or user request
 */

import { relations } from "drizzle-orm";
import { index, jsonb, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const supportTicketStatusEnum = pgEnum("support_ticket_status", [
  "open",
  "in_progress",
  "resolved",
  "closed",
]);

export const supportTicketSourceEnum = pgEnum("support_ticket_source", [
  "contact_form",
  "email",
  "phone",
]);

export const supportMessageAuthorEnum = pgEnum("support_message_author", ["user", "admin", "ai"]);

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: primaryId(),
    /** Submitter — NULL for guest tickets (only email + name). */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    name: text("name"),

    subject: text("subject").notNull(),
    status: supportTicketStatusEnum("status").notNull().default("open"),
    source: supportTicketSourceEnum("source").notNull().default("contact_form"),

    /** Tags help the admin queue triage — auto-assigned by the AI
     *  deflection helper from the corpus categories. */
    tags: jsonb("tags").$type<string[]>().notNull().default([]),

    /** Admin who currently owns the ticket. */
    assignedToUserId: uuid("assigned_to_user_id").references(() => users.id, {
      onDelete: "set null",
    }),

    /** Timestamps for SLA reporting. */
    firstResponseAt: timestamp("first_response_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),

    ...timestamps,
  },
  (t) => [
    index("support_tickets_status_idx").on(t.status),
    index("support_tickets_user_idx").on(t.userId),
    index("support_tickets_assigned_idx").on(t.assignedToUserId),
  ],
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: primaryId(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),

    author: supportMessageAuthorEnum("author").notNull(),
    /** NULL for AI + guest-user messages. */
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),

    body: text("body").notNull(),

    ...timestamps,
  },
  (t) => [index("support_messages_ticket_idx").on(t.ticketId, t.createdAt)],
);

export const supportTicketsRelations = relations(supportTickets, ({ many, one }) => ({
  messages: many(supportMessages),
  user: one(users, { fields: [supportTickets.userId], references: [users.id] }),
  assignedTo: one(users, {
    fields: [supportTickets.assignedToUserId],
    references: [users.id],
    relationName: "ticket_owner",
  }),
}));

export const supportMessagesRelations = relations(supportMessages, ({ one }) => ({
  ticket: one(supportTickets, {
    fields: [supportMessages.ticketId],
    references: [supportTickets.id],
  }),
  author: one(users, {
    fields: [supportMessages.authorUserId],
    references: [users.id],
  }),
}));

export type SupportTicket = typeof supportTickets.$inferSelect;
export type NewSupportTicket = typeof supportTickets.$inferInsert;
export type SupportMessage = typeof supportMessages.$inferSelect;
export type NewSupportMessage = typeof supportMessages.$inferInsert;
