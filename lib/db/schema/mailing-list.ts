/**
 * mailing_list — newsletter subscribers (the haat journal).
 *
 * Marketing consent lives here: a subscription IS the opt-in. unsubscribed_at
 * set on opt-out (kept for suppression, not deleted). source tags where the
 * signup came from for attribution.
 */

import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";

export const mailingList = pgTable(
  "mailing_list",
  {
    id: primaryId(),
    email: text("email").notNull().unique(),
    source: text("source"), // e.g. "footer", "home", "checkout"
    userId: uuid("user_id"), // set if subscribed while signed in (no FK — list outlives accounts)
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [index("mailing_list_email_idx").on(t.email)],
);

export type MailingListEntry = typeof mailingList.$inferSelect;
export type NewMailingListEntry = typeof mailingList.$inferInsert;
