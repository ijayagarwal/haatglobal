CREATE TYPE "public"."payout_status" AS ENUM('scheduled', 'processing', 'paid', 'failed', 'reversed');--> statement-breakpoint
CREATE TABLE "payouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seller_id" uuid NOT NULL,
	"amount_inr_minor" bigint NOT NULL,
	"source_breakdown" jsonb NOT NULL,
	"hold_ids" jsonb NOT NULL,
	"status" "payout_status" DEFAULT 'scheduled' NOT NULL,
	"payment_provider" text NOT NULL,
	"provider_payout_id" text,
	"provider_batch_id" text,
	"utr" text,
	"failure_reason" text,
	"firc_url" text,
	"scheduled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"settled_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD COLUMN "payout_id" uuid;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "razorpayx_fund_account_id" text;--> statement-breakpoint
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payouts_seller_idx" ON "payouts" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "payouts_status_idx" ON "payouts" USING btree ("status");--> statement-breakpoint
CREATE INDEX "payouts_scheduled_idx" ON "payouts" USING btree ("scheduled_at");--> statement-breakpoint
CREATE INDEX "payouts_provider_payout_idx" ON "payouts" USING btree ("provider_payout_id");--> statement-breakpoint
ALTER TABLE "escrow_holds" ADD CONSTRAINT "escrow_holds_payout_id_payouts_id_fk" FOREIGN KEY ("payout_id") REFERENCES "public"."payouts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "escrow_holds_payout_idx" ON "escrow_holds" USING btree ("payout_id");