ALTER TABLE "shipments" ADD COLUMN "commercial_invoice_path" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "packing_list_path" text;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "certificate_of_origin_path" text;