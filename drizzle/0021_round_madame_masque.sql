CREATE TYPE "public"."rfq_quantity_band" AS ENUM('small', 'medium', 'large', 'container');--> statement-breakpoint
CREATE TYPE "public"."rfq_status" AS ENUM('open', 'awarded', 'closed', 'cancelled');--> statement-breakpoint
CREATE TABLE "rfqs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"b2b_profile_id" uuid NOT NULL,
	"category_slug" text NOT NULL,
	"specs" text NOT NULL,
	"reference_image_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"materials" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"quantity" integer NOT NULL,
	"quantity_band" "rfq_quantity_band" NOT NULL,
	"target_unit_price_usd_minor" bigint,
	"deadline" timestamp with time zone,
	"destination_country" text NOT NULL,
	"certifications" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"payment_terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sample_requested" boolean DEFAULT false NOT NULL,
	"status" "rfq_status" DEFAULT 'open' NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"matched_seller_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"awarded_quote_id" uuid,
	"awarded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_b2b_profile_id_b2b_profiles_id_fk" FOREIGN KEY ("b2b_profile_id") REFERENCES "public"."b2b_profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rfqs_user_idx" ON "rfqs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "rfqs_profile_idx" ON "rfqs" USING btree ("b2b_profile_id");--> statement-breakpoint
CREATE INDEX "rfqs_status_idx" ON "rfqs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "rfqs_category_idx" ON "rfqs" USING btree ("category_slug");--> statement-breakpoint
CREATE INDEX "rfqs_closes_at_idx" ON "rfqs" USING btree ("closes_at");