ALTER TABLE "shipments" ADD COLUMN "pack_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "pack_escalated_at" timestamp with time zone;