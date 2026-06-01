/**
 * buyer_payment_methods — Plan P4.C066.
 *
 * Tokenised payment methods saved against a buyer's account. We
 * NEVER store raw PAN — only the PSP's vault token (Stripe
 * payment_method_id, Razorpay token_id, mock stub). Each row maps to
 * one provider customer id + token pair.
 *
 * `provider` matches PaymentProvider.name so the seam can route a
 * future charge through the same vault the token was minted by.
 *
 * `last4` + `brand` + `expMonth/Year` are decorative fields stored
 * for the picker UI; the PSP is the source of truth (and re-issues
 * tokens on card replacement). When a token is cycled, the buyer
 * re-adds the card.
 *
 * `isDefault` flips one-at-a-time in a transactional dance — same
 * pattern as buyer_addresses.
 */

import { boolean, index, integer, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { users } from "./users";

export const buyerPaymentMethods = pgTable(
  "buyer_payment_methods",
  {
    id: primaryId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),

    /** Matches PaymentProvider.name. */
    provider: text("provider").notNull(),
    /** PSP customer id — required for charge-with-saved-method calls. */
    providerCustomerId: text("provider_customer_id").notNull(),
    /** Vault token: Stripe pm_…, Razorpay token_…, mock pm_mock_…. */
    providerPaymentMethodId: text("provider_payment_method_id").notNull(),

    /** Decorative — picker UI uses these; PSP is source of truth. */
    brand: text("brand"), // visa / mastercard / amex / wallet-name / etc.
    last4: text("last4"),
    expMonth: integer("exp_month"),
    expYear: integer("exp_year"),

    isDefault: boolean("is_default").notNull().default(false),

    ...timestamps,
  },
  (t) => [
    index("buyer_payment_methods_user_idx").on(t.userId),
    index("buyer_payment_methods_default_idx").on(t.userId, t.isDefault),
    index("buyer_payment_methods_provider_idx").on(t.provider, t.providerPaymentMethodId),
  ],
);

export type BuyerPaymentMethod = typeof buyerPaymentMethods.$inferSelect;
export type NewBuyerPaymentMethod = typeof buyerPaymentMethods.$inferInsert;
