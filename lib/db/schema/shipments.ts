/**
 * shipments — one row per per-seller bundle on an order (Build Spec §14.4).
 *
 * Multi-seller cart → multi-shipment order. Each shipment carries the
 * seller's slice of the buyer-currency shipping cost + the bundle weight
 * + the ETA the buyer was quoted at checkout. Status walks the carrier
 * lifecycle (pending_pack → packed → shipped → in_transit →
 * out_for_delivery → delivered, with cancelled / exception escapes).
 *
 * `events` accumulates timestamped state transitions for the
 * tracking-timeline render on /orders/[orderNumber]. The real carrier
 * webhooks (P4.C046) append to this; until then `create.ts` seeds
 * the initial `pending_pack` event.
 *
 * `awb` (air-waybill / tracking number) + `labelUrl` stay NULL until
 * the seller marks-packed flow (P4.C043) calls bookShipment().
 */

import { relations, sql } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { primaryId, shipmentStatusEnum, timestamps } from "./_shared";
import { orders } from "./orders";
import { sellers } from "./sellers";

export type ShipmentEvent = {
  at: string; // ISO8601
  status:
    | "pending_pack"
    | "packed"
    | "shipped"
    | "in_transit"
    | "out_for_delivery"
    | "delivered"
    | "exception"
    | "cancelled";
  note?: string;
};

export const shipments = pgTable(
  "shipments",
  {
    id: primaryId(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    sellerId: uuid("seller_id").references(() => sellers.id, { onDelete: "set null" }),

    status: shipmentStatusEnum("status").notNull().default("pending_pack"),

    carrier: text("carrier").notNull().default("mock"),
    awb: text("awb"),
    labelUrl: text("label_url"),

    etaBusinessDaysFrom: integer("eta_business_days_from"),
    etaBusinessDaysTo: integer("eta_business_days_to"),

    totalWeightG: integer("total_weight_g").notNull(),
    shippingMinor: bigint("shipping_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),

    events: jsonb("events").$type<ShipmentEvent[]>().notNull().default([]),

    packedAt: timestamp("packed_at", { withTimezone: true }),
    shippedAt: timestamp("shipped_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),

    // P4.C044: pack-reminder + escalation timestamps. Cron job inspects
    // these to decide who gets the 48h nudge and the 72h support-handoff
    // log row. NULL means "not yet sent / not yet escalated."
    packReminderSentAt: timestamp("pack_reminder_sent_at", { withTimezone: true }),
    packEscalatedAt: timestamp("pack_escalated_at", { withTimezone: true }),

    // P4.C053: canonical Supabase Storage paths for the three customs
    // docs generated at mark-packed time. Reads go through a 5-minute
    // signed URL (see lib/docs/store.ts) — paths stay private until
    // requested by an authorised seller view.
    commercialInvoicePath: text("commercial_invoice_path"),
    packingListPath: text("packing_list_path"),
    certificateOfOriginPath: text("certificate_of_origin_path"),

    ...timestamps,
  },
  (t) => [
    index("shipments_order_idx").on(t.orderId),
    index("shipments_seller_idx").on(t.sellerId),
    index("shipments_status_idx").on(t.status),
    // Composite for the seller-orders tab filter (P4.C041 / P4.C094) —
    // the per-tab count + row query both filter on (seller_id, status).
    index("shipments_seller_status_idx").on(t.sellerId, t.status),
    // (carrier, awb) is the join key for inbound tracking webhooks — a
    // duplicate pair would route status updates (incl. deliveredAt and the
    // escrow clock) to an arbitrary bundle. The app-level check in
    // mark-packed gives the friendly error; this is the race-proof backstop.
    uniqueIndex("shipments_carrier_awb_uidx").on(t.carrier, t.awb).where(sql`${t.awb} IS NOT NULL`),
  ],
);

export const shipmentsRelations = relations(shipments, ({ one }) => ({
  order: one(orders, { fields: [shipments.orderId], references: [orders.id] }),
  seller: one(sellers, { fields: [shipments.sellerId], references: [sellers.id] }),
}));

export type Shipment = typeof shipments.$inferSelect;
export type NewShipment = typeof shipments.$inferInsert;
