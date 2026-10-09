CREATE TYPE "public"."ambassador_earning_kind" AS ENUM('commission', 'resale_margin', 'adjustment');--> statement-breakpoint
CREATE TYPE "public"."ambassador_earning_status" AS ENUM('pending', 'approved', 'paid', 'reversed');--> statement-breakpoint
CREATE TYPE "public"."ambassador_payout_method" AS ENUM('bank_in', 'upi', 'paypal');--> statement-breakpoint
CREATE TYPE "public"."ambassador_status" AS ENUM('pending', 'active', 'paused', 'rejected');--> statement-breakpoint
CREATE TABLE "ambassador_clicks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambassador_id" uuid NOT NULL,
	"resale_link_id" uuid,
	"landing_path" text,
	"country" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ambassador_earnings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambassador_id" uuid NOT NULL,
	"order_id" uuid,
	"order_item_id" uuid,
	"seller_id" uuid,
	"resale_link_id" uuid,
	"kind" "ambassador_earning_kind" NOT NULL,
	"base_inr_minor" bigint,
	"rate_bps" integer,
	"amount_inr_minor" bigint NOT NULL,
	"status" "ambassador_earning_status" DEFAULT 'pending' NOT NULL,
	"approved_at" timestamp with time zone,
	"reversed_at" timestamp with time zone,
	"reverse_reason" text,
	"note" text,
	"payout_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ambassador_payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambassador_id" uuid NOT NULL,
	"amount_inr_minor" bigint NOT NULL,
	"tds_inr_minor" bigint DEFAULT 0 NOT NULL,
	"method" "ambassador_payout_method" NOT NULL,
	"reference" text NOT NULL,
	"paid_currency" text,
	"paid_amount_minor" bigint,
	"notes" text,
	"paid_at" timestamp with time zone NOT NULL,
	"created_by_user_id" uuid,
	"earning_ids" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ambassadors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" "ambassador_status" DEFAULT 'pending' NOT NULL,
	"display_name" text NOT NULL,
	"country_code" text,
	"city" text,
	"channels" text[] DEFAULT '{}' NOT NULL,
	"audience_size" text,
	"profile_links" text,
	"pitch" text,
	"terms_accepted_at" timestamp with time zone NOT NULL,
	"commission_bps_override" integer,
	"approved_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"admin_note" text,
	"message_to_ambassador" text,
	"payout_method" "ambassador_payout_method",
	"payout_account_name" text,
	"payout_ifsc" text,
	"payout_account_number_encrypted" text,
	"payout_account_last4" text,
	"payout_upi_id" text,
	"payout_paypal_email" text,
	"payout_pan_encrypted" text,
	"payout_details_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "ambassadors_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "resale_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ambassador_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"code" text NOT NULL,
	"margin_inr_minor" bigint NOT NULL,
	"note" text,
	"active" boolean DEFAULT true NOT NULL,
	"view_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "resale_link_id" uuid;--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "refunded_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "resale_link_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "resale_margin_inr_minor" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "ambassador_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "attribution_source" text;--> statement-breakpoint
ALTER TABLE "ambassador_clicks" ADD CONSTRAINT "ambassador_clicks_ambassador_id_ambassadors_id_fk" FOREIGN KEY ("ambassador_id") REFERENCES "public"."ambassadors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_clicks" ADD CONSTRAINT "ambassador_clicks_resale_link_id_resale_links_id_fk" FOREIGN KEY ("resale_link_id") REFERENCES "public"."resale_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ADD CONSTRAINT "ambassador_earnings_ambassador_id_ambassadors_id_fk" FOREIGN KEY ("ambassador_id") REFERENCES "public"."ambassadors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ADD CONSTRAINT "ambassador_earnings_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ADD CONSTRAINT "ambassador_earnings_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ADD CONSTRAINT "ambassador_earnings_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ADD CONSTRAINT "ambassador_earnings_resale_link_id_resale_links_id_fk" FOREIGN KEY ("resale_link_id") REFERENCES "public"."resale_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ADD CONSTRAINT "ambassador_earnings_payout_id_ambassador_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."ambassador_payouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_payouts" ADD CONSTRAINT "ambassador_payouts_ambassador_id_ambassadors_id_fk" FOREIGN KEY ("ambassador_id") REFERENCES "public"."ambassadors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassador_payouts" ADD CONSTRAINT "ambassador_payouts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassadors" ADD CONSTRAINT "ambassadors_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambassadors" ADD CONSTRAINT "ambassadors_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resale_links" ADD CONSTRAINT "resale_links_ambassador_id_ambassadors_id_fk" FOREIGN KEY ("ambassador_id") REFERENCES "public"."ambassadors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resale_links" ADD CONSTRAINT "resale_links_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ambassador_clicks_ambassador_created_idx" ON "ambassador_clicks" USING btree ("ambassador_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ambassador_earnings_item_kind_idx" ON "ambassador_earnings" USING btree ("order_item_id","kind");--> statement-breakpoint
CREATE INDEX "ambassador_earnings_ambassador_status_idx" ON "ambassador_earnings" USING btree ("ambassador_id","status");--> statement-breakpoint
CREATE INDEX "ambassador_earnings_order_idx" ON "ambassador_earnings" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "ambassador_payouts_ambassador_idx" ON "ambassador_payouts" USING btree ("ambassador_id","paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ambassadors_code_idx" ON "ambassadors" USING btree ("code");--> statement-breakpoint
CREATE INDEX "ambassadors_status_idx" ON "ambassadors" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "resale_links_code_idx" ON "resale_links" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "resale_links_ambassador_product_idx" ON "resale_links" USING btree ("ambassador_id","product_id");--> statement-breakpoint
CREATE INDEX "resale_links_product_idx" ON "resale_links" USING btree ("product_id");--> statement-breakpoint
-- ---------------------------------------------------------------------------
-- Hand-written below this line.
-- ---------------------------------------------------------------------------
-- Default-deny for the PostgREST roles, like every other table (the app reads
-- through Drizzle as the table owner and is unaffected).
ALTER TABLE "ambassadors" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ambassador_clicks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ambassador_earnings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ambassador_payouts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "resale_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "ambassadors", "ambassador_clicks", "ambassador_earnings", "ambassador_payouts", "resale_links" FROM anon, authenticated;--> statement-breakpoint
-- Holds already refunded in full: record the refunded amount so the ledger's
-- "kept share" reads zero for them too.
UPDATE "escrow_holds" SET "refunded_minor" = "amount_minor" WHERE "status" = 'refunded' AND "refunded_minor" = 0;
