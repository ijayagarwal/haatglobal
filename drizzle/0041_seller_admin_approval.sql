ALTER TABLE "sellers" ADD COLUMN "admin_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "admin_review_note" text;--> statement-breakpoint
-- Backfill: every seller that predates the admin-verification gate is
-- treated as already approved so live shops keep publishing. New sellers
-- created after this migration start with NULL (pending review).
UPDATE "sellers" SET "admin_approved_at" = COALESCE("onboarding_completed_at", "created_at") WHERE "admin_approved_at" IS NULL;