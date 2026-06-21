/**
 * Shared schema primitives — column helpers, enums, and the auth.users
 * reference. Imported by every table module.
 *
 * Conventions (per Developer Build Spec §14):
 *   • Every table has id (uuid), created_at, updated_at, deleted_at (soft).
 *   • snake_case column names (drizzle casing handles JS camelCase ↔ snake).
 *   • Timestamps are timestamptz; we store UTC and format on display.
 */

import { sql } from "drizzle-orm";
import { pgEnum, timestamp, uuid } from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------
// Supabase auth linkage
// ---------------------------------------------------------------------------
// Supabase manages auth.users. We deliberately do NOT model an ORM-level FK to
// it: Drizzle's migration engine would try to CREATE the auth schema/table,
// colliding with Supabase's managed one. Instead, public.users.id is set equal
// to the auth uid in the signup Server Action (P1.C036/C042).
//
// The DB-level FK + ON DELETE CASCADE (so removing an auth user purges the
// profile) is a real hardening win — tracked as a hand-written trigger/
// constraint migration in the security-hardening chunk (P4.C081), kept out of
// Drizzle's snapshot to avoid diff drift. See BACKLOG.md.

// ---------------------------------------------------------------------------
// Shared column groups
// ---------------------------------------------------------------------------

/** created_at / updated_at / deleted_at — spread into every table. */
export const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
};

/** Standard primary key for tables that don't link to auth.users. */
export function primaryId() {
  return uuid("id").primaryKey().default(sql`gen_random_uuid()`);
}

// ---------------------------------------------------------------------------
// Enums (Postgres native enums)
// ---------------------------------------------------------------------------

export const userTypeEnum = pgEnum("user_type", [
  "buyer",
  "seller",
  "b2b_buyer",
  "admin",
  "support",
  "field_rep",
]);

export const businessTypeEnum = pgEnum("business_type", [
  "individual",
  "proprietorship",
  "partnership",
  "llp",
  "pvt_ltd",
]);

/** Buyer sub-type chosen at signup. Drives the optional business profile. */
export const buyerKindEnum = pgEnum("buyer_kind", ["individual", "business"]);

/** Per-product quote-request lifecycle (seller-opt-in bulk RFQ). */
export const quoteRequestStatusEnum = pgEnum("quote_request_status", [
  "open", // buyer submitted; awaiting seller
  "responded", // seller sent a quote
  "declined", // seller declined
]);

export const sellerTierEnum = pgEnum("seller_tier", ["new", "verified", "trade"]);

export const onboardingMethodEnum = pgEnum("onboarding_method", [
  "web_self",
  "field_rep",
  "whatsapp",
]);

export const productStatusEnum = pgEnum("product_status", [
  "draft",
  "review",
  "published",
  "archived",
]);

export const mediaTypeEnum = pgEnum("media_type", ["image", "video"]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending", // payment intent created, not yet confirmed
  "paid", // confirmed; sellers see it on their dashboards
  "processing", // at least one shipment packed
  "shipped", // every shipment shipped
  "delivered", // every shipment delivered
  "cancelled",
  "refunded",
]);

export const shipmentStatusEnum = pgEnum("shipment_status", [
  "pending_pack",
  "packed",
  "shipped",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "exception",
  "cancelled",
]);

export const escrowStatusEnum = pgEnum("escrow_status", ["held", "released", "refunded"]);

/**
 * Payout state machine. `scheduled` is the haat-side row created
 * before we hit the payout provider; flips to `processing` once the
 * provider has accepted the request, then `paid` on success (UTR
 * available) or `failed` on rejection. `reversed` is the rare path
 * when a paid payout bounces (bad account); we treat it as a fresh
 * scheduled payout in the next batch.
 */
export const payoutStatusEnum = pgEnum("payout_status", [
  "scheduled",
  "processing",
  "paid",
  "failed",
  "reversed",
]);
