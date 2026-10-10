CREATE TYPE "public"."ad_campaign_goal" AS ENUM('sales', 'visibility', 'new_market', 'festive', 'launch');--> statement-breakpoint
CREATE TYPE "public"."ad_campaign_status" AS ENUM('requested', 'in_review', 'proposed', 'approved', 'live', 'completed', 'declined', 'cancelled');--> statement-breakpoint
ALTER TYPE "public"."notification_kind" ADD VALUE 'ad_campaign_update';--> statement-breakpoint
CREATE TABLE "ad_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"seller_id" uuid NOT NULL,
	"requested_by_user_id" uuid,
	"status" "ad_campaign_status" DEFAULT 'requested' NOT NULL,
	"goal" "ad_campaign_goal" NOT NULL,
	"channels" text[] NOT NULL,
	"markets" text[] NOT NULL,
	"product_ids" uuid[] NOT NULL,
	"monthly_budget_inr_minor" bigint NOT NULL,
	"duration_days" integer NOT NULL,
	"preferred_start_on" date,
	"contact_method" text,
	"contact_phone" text,
	"seller_note" text,
	"management_fee_bps" integer NOT NULL,
	"co_invest_bps" integer DEFAULT 0 NOT NULL,
	"plan_text" text,
	"proposed_budget_inr_minor" bigint,
	"proposed_fee_inr_minor" bigint,
	"starts_on" date,
	"ends_on" date,
	"proposed_at" timestamp with time zone,
	"approved_at" timestamp with time zone,
	"amount_paid_inr_minor" bigint,
	"payment_ref" text,
	"paid_at" timestamp with time zone,
	"spend_inr_minor" bigint,
	"impressions" integer,
	"clicks" integer,
	"orders" integer,
	"sales_inr_minor" bigint,
	"results_note" text,
	"results_updated_at" timestamp with time zone,
	"decline_reason" text,
	"admin_note" text,
	"live_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_campaigns" ADD CONSTRAINT "ad_campaigns_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ad_campaigns_code_uniq" ON "ad_campaigns" USING btree ("code");--> statement-breakpoint
CREATE INDEX "ad_campaigns_seller_idx" ON "ad_campaigns" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "ad_campaigns_status_idx" ON "ad_campaigns" USING btree ("status");--> statement-breakpoint
-- Server-only table: the app reaches it through its own connection; the
-- public API roles get nothing (same lock-down as every other table).
ALTER TABLE "ad_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "ad_campaigns" FROM anon, authenticated;
