CREATE TABLE "platform_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "pricing_model" text;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "goods_seller_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "goods_list_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "shipping_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "duty_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "tax_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "seller_payout_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "frozen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "frozen_reason" text;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "seller_unit_price_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "markup_bps" integer;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "created_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "payouts" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "seller_price_delta_inr" bigint;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "seller_price_inr" bigint;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "razorpayx_contact_id" text;--> statement-breakpoint
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- ---------------------------------------------------------------------------
-- Hand-written below this line (drizzle-kit generates DDL only).
-- ---------------------------------------------------------------------------
-- Same default-deny posture as every other table (scripts/rls.mjs): RLS on,
-- no policies, nothing granted to the PostgREST roles. The app reads through
-- Drizzle as the table owner and is unaffected.
ALTER TABLE "platform_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "platform_settings" FROM anon, authenticated;--> statement-breakpoint
-- The marketplace margin, recorded explicitly so the admin Economics page
-- shows the value the catalogue was priced at.
INSERT INTO "platform_settings" ("key", "value") VALUES ('pricing', '{"markupBps": 2500}'::jsonb)
  ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
-- Seller price model backfill. Until now base_price_inr held the price the
-- seller typed; it becomes their seller price (what they are paid), and the
-- buyer list price becomes seller price + 25%, rounded up to the rupee.
-- Exact twin of lib/pricing/markup.ts listPriceFromSellerPrice and
-- lib/pricing/reprice.ts. Idempotent: re-running changes nothing.
UPDATE "products" SET "seller_price_inr" = "base_price_inr"
  WHERE "seller_price_inr" IS NULL AND "base_price_inr" IS NOT NULL;--> statement-breakpoint
UPDATE "products" SET "base_price_inr" = ceil(("seller_price_inr"::numeric * 12500) / 1000000) * 100
  WHERE "seller_price_inr" IS NOT NULL
    AND "base_price_inr" IS DISTINCT FROM ceil(("seller_price_inr"::numeric * 12500) / 1000000) * 100;--> statement-breakpoint
UPDATE "product_variants" SET "seller_price_delta_inr" = "price_delta_inr"
  WHERE "seller_price_delta_inr" IS NULL AND "price_delta_inr" IS NOT NULL;--> statement-breakpoint
UPDATE "product_variants" SET "price_delta_inr" = ceil(("seller_price_delta_inr"::numeric * 12500) / 1000000) * 100
  WHERE "seller_price_delta_inr" IS NOT NULL
    AND "price_delta_inr" IS DISTINCT FROM ceil(("seller_price_delta_inr"::numeric * 12500) / 1000000) * 100;
