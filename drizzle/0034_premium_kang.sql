ALTER TABLE "rfqs" ADD COLUMN "flagged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rfqs" ADD COLUMN "flagged_reason" text;--> statement-breakpoint
ALTER TABLE "rfqs" ADD COLUMN "flagged_by_user_id" uuid;