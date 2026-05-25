/**
 * bank_accounts — seller payout destinations.
 *
 * Developer Build Spec §14 + §16.1 (PII encrypted at rest).
 *
 * The account number is stored ENCRYPTED (AES-256-GCM ciphertext in
 * account_number_encrypted via lib/crypto, P2.C028). Only the last 4 digits
 * are kept in clear for display. IFSC is validated by a CHECK constraint.
 * Penny-drop verification (mocked at MVP) sets verified + verified_name.
 */

import { relations, sql } from "drizzle-orm";
import { boolean, check, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountHolderName: text("account_holder_name").notNull(),
    ifsc: text("ifsc").notNull(),
    accountNumberEncrypted: text("account_number_encrypted").notNull(),
    accountNumberLast4: text("account_number_last4").notNull(),
    bankName: text("bank_name"),
    verified: boolean("verified").notNull().default(false),
    verifiedName: text("verified_name"), // name returned by penny-drop
    ...timestamps,
  },
  (t) => [
    // Indian IFSC: 4 letters + '0' + 6 alphanumerics
    check("bank_accounts_ifsc_format", sql`${t.ifsc} ~ '^[A-Z]{4}0[A-Z0-9]{6}$'`),
  ],
);

export const bankAccountsRelations = relations(bankAccounts, ({ one }) => ({
  user: one(users, {
    fields: [bankAccounts.userId],
    references: [users.id],
  }),
}));

export type BankAccount = typeof bankAccounts.$inferSelect;
export type NewBankAccount = typeof bankAccounts.$inferInsert;
