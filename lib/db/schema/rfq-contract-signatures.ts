/**
 * rfq_contract_signatures — Plan P5.C051.
 *
 * Append-only audit log of e-signatures on RFQ contracts. One row
 * per (contract, party) — buyer signs at accept-time, seller signs
 * when they open the contract from their dashboard.
 *
 * The (contractId, party) unique index enforces "one signature per
 * party per contract". Re-signing is not supported; if the parties
 * need to amend terms, a new contract row is the path.
 *
 * Separating signatures from rfq_contracts means:
 *   • Future multi-party signatures (e.g. a guarantor) need only
 *     a new row, not a column.
 *   • The contract row itself can be re-rendered as a PDF without
 *     touching signature semantics — they live in their own table.
 *   • The audit trail (who signed what, when, from where) is
 *     immutable + easy to query.
 */

import { relations } from "drizzle-orm";
import { pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { rfqContracts } from "./rfq-contracts";

export const contractPartyEnum = pgEnum("rfq_contract_party", ["buyer", "seller"]);

export const rfqContractSignatures = pgTable(
  "rfq_contract_signatures",
  {
    id: primaryId(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => rfqContracts.id, { onDelete: "cascade" }),
    party: contractPartyEnum("party").notNull(),

    /** Typed-name signature — DocuSign-lite per Build Spec §9.3. */
    signatureName: text("signature_name").notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true }).notNull(),
    /** Forensic IP the signature was captured from. Optional —
     *  cron-driven flows + reverse-proxy headers may not surface
     *  one; the typed-name + timestamp are the minimum bar. */
    signatureIp: text("signature_ip"),

    ...timestamps,
  },
  (t) => [uniqueIndex("rfq_contract_signatures_party_unq").on(t.contractId, t.party)],
);

export const rfqContractSignaturesRelations = relations(rfqContractSignatures, ({ one }) => ({
  contract: one(rfqContracts, {
    fields: [rfqContractSignatures.contractId],
    references: [rfqContracts.id],
  }),
}));

export type RfqContractSignature = typeof rfqContractSignatures.$inferSelect;
export type NewRfqContractSignature = typeof rfqContractSignatures.$inferInsert;
