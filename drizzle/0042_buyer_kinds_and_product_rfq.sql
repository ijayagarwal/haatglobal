CREATE TYPE "public"."buyer_kind" AS ENUM('individual', 'business');--> statement-breakpoint
CREATE TYPE "public"."quote_request_status" AS ENUM('open', 'responded', 'declined');--> statement-breakpoint
CREATE TABLE "buyer_business_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"business_name" text,
	"headquarters_country" text,
	"registration_number" text,
	"website" text,
	"business_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "buyer_business_profiles_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "product_quote_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"buyer_user_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"note" text,
	"status" "quote_request_status" DEFAULT 'open' NOT NULL,
	"seller_response_note" text,
	"seller_quoted_unit_price_inr" bigint,
	"seller_lead_time_days" integer,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "rfq_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "rfq_min_qty" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "buyer_kind" "buyer_kind" DEFAULT 'individual' NOT NULL;--> statement-breakpoint
ALTER TABLE "buyer_business_profiles" ADD CONSTRAINT "buyer_business_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_quote_requests" ADD CONSTRAINT "product_quote_requests_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_quote_requests" ADD CONSTRAINT "product_quote_requests_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_quote_requests" ADD CONSTRAINT "product_quote_requests_buyer_user_id_users_id_fk" FOREIGN KEY ("buyer_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pqr_seller_idx" ON "product_quote_requests" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "pqr_buyer_idx" ON "product_quote_requests" USING btree ("buyer_user_id");--> statement-breakpoint
CREATE INDEX "pqr_product_idx" ON "product_quote_requests" USING btree ("product_id");