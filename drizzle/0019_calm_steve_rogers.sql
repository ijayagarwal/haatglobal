ALTER TABLE "sellers" ADD COLUMN "tier_demotion_warned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "tier_demotion_warned_to" "seller_tier";