ALTER TABLE "sellers" ADD COLUMN "ships_internationally" boolean;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "social_links" text;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "other_platforms" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "buyer_kind_chosen_at" timestamp with time zone;