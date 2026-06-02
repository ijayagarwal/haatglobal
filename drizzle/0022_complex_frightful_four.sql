CREATE TYPE "public"."rfq_quote_status" AS ENUM('invited', 'submitted', 'countered', 'accepted', 'declined', 'withdrawn', 'expired');--> statement-breakpoint
CREATE TABLE "rfq_quotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"status" "rfq_quote_status" DEFAULT 'invited' NOT NULL,
	"ai_rank_score" double precision,
	"unit_price_usd_minor" bigint,
	"moq" integer,
	"lead_time_days" integer,
	"validity_days" integer,
	"payment_terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text,
	"attachment_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"submitted_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_rfq_id_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rfq_quotes_rfq_idx" ON "rfq_quotes" USING btree ("rfq_id");--> statement-breakpoint
CREATE INDEX "rfq_quotes_seller_idx" ON "rfq_quotes" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "rfq_quotes_status_idx" ON "rfq_quotes" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_quotes_rfq_seller_unq" ON "rfq_quotes" USING btree ("rfq_id","seller_id");