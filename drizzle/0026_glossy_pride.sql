CREATE TYPE "public"."rfq_contract_party" AS ENUM('buyer', 'seller');--> statement-breakpoint
CREATE TYPE "public"."rfq_production_milestone" AS ENUM('raw_materials', 'in_production', 'qc', 'shipped', 'customs', 'delivered');--> statement-breakpoint
CREATE TABLE "rfq_contract_signatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" uuid NOT NULL,
	"party" "rfq_contract_party" NOT NULL,
	"signature_name" text NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"signature_ip" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "rfq_production_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" uuid NOT NULL,
	"milestone" "rfq_production_milestone" NOT NULL,
	"reached_at" timestamp with time zone NOT NULL,
	"photos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"seller_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "rfq_contract_signatures" ADD CONSTRAINT "rfq_contract_signatures_contract_id_rfq_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."rfq_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rfq_production_milestones" ADD CONSTRAINT "rfq_production_milestones_contract_id_rfq_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."rfq_contracts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_contract_signatures_party_unq" ON "rfq_contract_signatures" USING btree ("contract_id","party");--> statement-breakpoint
CREATE UNIQUE INDEX "rfq_production_milestones_unq" ON "rfq_production_milestones" USING btree ("contract_id","milestone");--> statement-breakpoint
ALTER TABLE "rfq_contracts" DROP COLUMN "buyer_signature_name";--> statement-breakpoint
ALTER TABLE "rfq_contracts" DROP COLUMN "buyer_signature_at";--> statement-breakpoint
ALTER TABLE "rfq_contracts" DROP COLUMN "buyer_signature_ip";--> statement-breakpoint
ALTER TABLE "rfq_contracts" DROP COLUMN "seller_signature_name";--> statement-breakpoint
ALTER TABLE "rfq_contracts" DROP COLUMN "seller_signature_at";--> statement-breakpoint
ALTER TABLE "rfq_contracts" DROP COLUMN "seller_signature_ip";