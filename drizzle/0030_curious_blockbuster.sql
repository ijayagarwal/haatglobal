ALTER TABLE "sellers" ADD COLUMN "gst_lut_on_file" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "ad_code" text;--> statement-breakpoint
ALTER TABLE "sellers" ADD COLUMN "bank_fema_ready" boolean DEFAULT false NOT NULL;