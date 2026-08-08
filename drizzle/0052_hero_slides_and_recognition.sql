CREATE TYPE "public"."hero_slide_kind" AS ENUM('image', 'video');--> statement-breakpoint
CREATE TYPE "public"."recognition_group" AS ENUM('backed_by', 'part_of', 'built_with', 'featured_in');--> statement-breakpoint
CREATE TABLE "hero_slides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "hero_slide_kind" DEFAULT 'image' NOT NULL,
	"media_url" text NOT NULL,
	"poster_url" text,
	"alt" text,
	"kicker" text,
	"headline" text NOT NULL,
	"subhead" text,
	"cta_label" text,
	"cta_href" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "recognition_logos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"logo_url" text NOT NULL,
	"href" text,
	"group" "recognition_group" DEFAULT 'built_with' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "hero_slides_active_position_idx" ON "hero_slides" USING btree ("active","position");--> statement-breakpoint
CREATE INDEX "recognition_logos_active_position_idx" ON "recognition_logos" USING btree ("active","position");