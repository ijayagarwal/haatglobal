CREATE TYPE "public"."hero_fit" AS ENUM('cover', 'contain');--> statement-breakpoint
ALTER TABLE "recognition_logos" ALTER COLUMN "group" SET DEFAULT 'supported_by';--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "mobile_media_url" text;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "fit" "hero_fit" DEFAULT 'cover' NOT NULL;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "focal_x" integer DEFAULT 50 NOT NULL;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "focal_y" integer DEFAULT 50 NOT NULL;