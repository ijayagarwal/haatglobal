ALTER TABLE "hero_slides" ADD COLUMN "media_width" integer;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "media_height" integer;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "show_overlay" boolean DEFAULT true NOT NULL;