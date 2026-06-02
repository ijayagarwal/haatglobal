CREATE TABLE "rfq_contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rfq_id" uuid NOT NULL,
	"quote_id" uuid NOT NULL,
	"seller_id" uuid NOT NULL,
	"b2b_profile_id" uuid NOT NULL,
	"unit_price_usd_minor" bigint NOT NULL,
	"quantity" integer NOT NULL,
	"total_usd_minor" bigint NOT NULL,
	"lead_time_days" integer NOT NULL,
	"payment_terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"buyer_signature_name" text NOT NULL,
	"buyer_signature_at" timestamp with time zone NOT NULL,
	"buyer_signature_ip" text,
	"seller_signature_name" text,
	"seller_signature_at" timestamp with time zone,
	"seller_signature_ip" text,
	"pdf_storage_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "rfq_contracts_rfq_id_unique" UNIQUE("rfq_id"),
	CONSTRAINT "rfq_contracts_quote_id_unique" UNIQUE("quote_id")
);
--> statement-breakpoint
ALTER TABLE "rfq_quotes" ADD COLUMN "counter_offer" jsonb;--> statement-breakpoint
ALTER TABLE "rfq_contracts" ADD CONSTRAINT "rfq_contracts_rfq_id_rfqs_id_fk" FOREIGN KEY ("rfq_id") REFERENCES "public"."rfqs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_contracts" ADD CONSTRAINT "rfq_contracts_quote_id_rfq_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."rfq_quotes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_contracts" ADD CONSTRAINT "rfq_contracts_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_contracts" ADD CONSTRAINT "rfq_contracts_b2b_profile_id_b2b_profiles_id_fk" FOREIGN KEY ("b2b_profile_id") REFERENCES "public"."b2b_profiles"("id") ON DELETE cascade ON UPDATE no action;