CREATE TYPE "public"."hero_link_mode" AS ENUM('button', 'media');--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "link_mode" "hero_link_mode" DEFAULT 'button' NOT NULL;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "duration_ms" integer DEFAULT 6000 NOT NULL;--> statement-breakpoint
ALTER TABLE "hero_slides" ADD COLUMN "allow_audio" boolean DEFAULT false NOT NULL;