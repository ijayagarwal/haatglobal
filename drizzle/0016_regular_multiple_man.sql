CREATE TABLE "tax_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"seller_id" uuid,
	"taxable_inr_minor" bigint NOT NULL,
	"tcs_inr_minor" bigint NOT NULL,
	"seller_gstin_snapshot" text,
	"accrued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"remitted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "tax_ledger" ADD CONSTRAINT "tax_ledger_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_ledger" ADD CONSTRAINT "tax_ledger_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tax_ledger_order_idx" ON "tax_ledger" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "tax_ledger_seller_idx" ON "tax_ledger" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "tax_ledger_accrued_idx" ON "tax_ledger" USING btree ("accrued_at");