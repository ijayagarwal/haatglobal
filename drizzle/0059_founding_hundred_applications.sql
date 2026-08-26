CREATE TYPE "public"."applicant_kind" AS ENUM('artisan', 'family_workshop', 'cooperative', 'd2c_brand', 'exporter');--> statement-breakpoint
CREATE TYPE "public"."application_status" AS ENUM('new', 'reviewing', 'shortlisted', 'selected', 'waitlisted', 'declined', 'withdrawn');--> statement-breakpoint
CREATE TYPE "public"."export_experience" AS ENUM('never', 'occasionally', 'regularly');--> statement-breakpoint
CREATE TYPE "public"."production_band" AS ENUM('under_50', '50_200', '200_1000', '1000_plus');--> statement-breakpoint
CREATE TYPE "public"."revenue_band" AS ENUM('pre_revenue', 'under_1l', '1l_5l', '5l_25l', '25l_plus');--> statement-breakpoint
CREATE TABLE "founding_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"brand_name" text NOT NULL,
	"applicant_kind" "applicant_kind" NOT NULL,
	"city" text NOT NULL,
	"state" text NOT NULL,
	"category_primary" text NOT NULL,
	"years_making" integer,
	"team_size" integer,
	"website" text,
	"instagram" text,
	"other_platforms" text,
	"production_band" "production_band" NOT NULL,
	"revenue_band" "revenue_band",
	"export_experience" "export_experience" NOT NULL,
	"has_gst" boolean DEFAULT false NOT NULL,
	"has_iec" boolean DEFAULT false NOT NULL,
	"can_ship_samples" boolean DEFAULT false NOT NULL,
	"product_story" text NOT NULL,
	"why_haat" text,
	"referral_source" text,
	"status" "application_status" DEFAULT 'new' NOT NULL,
	"admin_score" integer,
	"admin_note" text,
	"reviewed_at" timestamp with time zone,
	"reviewed_by_user_id" uuid,
	"linked_seller_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "founding_applications" ADD CONSTRAINT "founding_applications_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "founding_applications" ADD CONSTRAINT "founding_applications_linked_seller_id_sellers_id_fk" FOREIGN KEY ("linked_seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "founding_applications_status_created_idx" ON "founding_applications" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "founding_applications_email_idx" ON "founding_applications" USING btree ("email");