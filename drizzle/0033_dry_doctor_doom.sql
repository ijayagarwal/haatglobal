ALTER TABLE "sellers" ADD COLUMN "tier_override_reason" text;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "tier_override_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "suspended_reason" text;