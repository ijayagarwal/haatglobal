/**
 * rfq_production_milestones — Plan P5.C053-054.
 *
 * Build Spec §9.1: B2B orders track production beyond B2C shipping
 * milestones. Each accepted RFQ contract walks:
 *
 *   raw_materials → in_production → qc → shipped → customs → delivered
 *
 * The seller posts an update per milestone; the buyer's contract
 * page renders the timeline. Photos (jsonb of URLs) optional per
 * milestone — QC + raw materials are where they matter most.
 *
 * One row per (contract, milestone). Unique index enforces idempotency:
 * the seller can't post the same milestone twice, and the seller's
 * "edit photos" path runs as an UPDATE not an INSERT.
 *
 * Status-change emails to the buyer (P5.C088 notifications) fire
 * on insert; they're scheduled by the orchestrator, not this table.
 */

import { relations } from "drizzle-orm";
import { jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { primaryId, timestamps } from "./_shared";
import { rfqContracts } from "./rfq-contracts";

/** Stage enum — declared in Build Spec §9.1 order so a
 *  Postgres comparison ordering works as expected. */
export const productionMilestoneEnum = pgEnum("rfq_production_milestone", [
  "raw_materials",
  "in_production",
  "qc",
  "shipped",
  "customs",
  "delivered",
]);

export const rfqProductionMilestones = pgTable(
  "rfq_production_milestones",
  {
    id: primaryId(),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => rfqContracts.id, { onDelete: "cascade" }),
    milestone: productionMilestoneEnum("milestone").notNull(),

    /** When the seller marked this milestone reached. */
    reachedAt: timestamp("reached_at", { withTimezone: true }).notNull(),
    /** Public-URL photos the seller posted (factory floor, QC
     *  pass, packed crate, etc.). Empty array = no photos. */
    photos: jsonb("photos").$type<string[]>().notNull().default([]),
    /** Plain-text note from the seller — defaults empty. */
    sellerNote: text("seller_note"),

    ...timestamps,
  },
  (t) => [uniqueIndex("rfq_production_milestones_unq").on(t.contractId, t.milestone)],
);

export const rfqProductionMilestonesRelations = relations(rfqProductionMilestones, ({ one }) => ({
  contract: one(rfqContracts, {
    fields: [rfqProductionMilestones.contractId],
    references: [rfqContracts.id],
  }),
}));

export type RfqProductionMilestone = typeof rfqProductionMilestones.$inferSelect;
export type NewRfqProductionMilestone = typeof rfqProductionMilestones.$inferInsert;
