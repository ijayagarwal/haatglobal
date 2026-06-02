CREATE TYPE "public"."rfq_contract_payment_method" AS ENUM('escrow', 'wire', 'lc');--> statement-breakpoint
CREATE TYPE "public"."rfq_contract_payment_role" AS ENUM('full', 'deposit', 'final');--> statement-breakpoint
CREATE TYPE "public"."rfq_contract_payment_status" AS ENUM('pending', 'submitted', 'confirmed', 'rejected');--> statement-breakpoint
CREATE TABLE "rfq_contract_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" uuid NOT NULL,
	"method" "rfq_contract_payment_method" NOT NULL,
	"role" "rfq_contract_payment_role" NOT NULL,
	"status" "rfq_contract_payment_status" DEFAULT 'pending' NOT NULL,
	"percent" integer NOT NULL,
	"amount_usd_minor" bigint NOT NULL,
	"bank_wire_utr_ref" text,
	"lc_document_url" text,
	"escrow_payment_intent_id" text,
	"notes" text,
	"submitted_at" timestamp with time zone,
	"confirmed_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "rfq_contract_payments" ADD CONSTRAINT "rfq_contract_payments_contract_id_rfq_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."rfq_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rfq_contract_payments_contract_idx" ON "rfq_contract_payments" USING btree ("contract_id");--> statement-breakpoint
CREATE INDEX "rfq_contract_payments_status_idx" ON "rfq_contract_payments" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_contract_payments_role_unq" ON "rfq_contract_payments" USING btree ("contract_id","role");