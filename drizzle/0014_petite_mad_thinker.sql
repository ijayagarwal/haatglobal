CREATE TYPE "public"."refund_reason" AS ENUM('damaged_in_transit', 'wrong_item', 'not_as_described', 'never_arrived', 'other');--> statement-breakpoint
CREATE TYPE "public"."refund_resolution" AS ENUM('keep_it_refund', 'partial_refund', 'full_refund_return');--> statement-breakpoint
CREATE TYPE "public"."refund_status" AS ENUM('pending', 'approved', 'refunded', 'contested', 'denied', 'closed');--> statement-breakpoint
CREATE TYPE "public"."refund_tier" AS ENUM('keep_it', 'partial_or_return', 'full_return');--> statement-breakpoint
CREATE TABLE "refund_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid,
	"seller_id" uuid,
	"requested_by_user_id" uuid,
	"escrow_hold_id" uuid,
	"reason" "refund_reason" NOT NULL,
	"note" text,
	"tier" "refund_tier" NOT NULL,
	"resolution" "refund_resolution",
	"line_amount_minor" bigint NOT NULL,
	"refunded_amount_minor" bigint,
	"currency" text NOT NULL,
	"photo_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "refund_status" DEFAULT 'pending' NOT NULL,
	"refunded_at" timestamp with time zone,
	"contested_at" timestamp with time zone,
	"contest_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_seller_id_sellers_id_fk" FOREIGN KEY ("seller_id") REFERENCES "public"."sellers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_escrow_hold_id_escrow_holds_id_fk" FOREIGN KEY ("escrow_hold_id") REFERENCES "public"."escrow_holds"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refund_requests_order_idx" ON "refund_requests" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "refund_requests_seller_idx" ON "refund_requests" USING btree ("seller_id");--> statement-breakpoint
CREATE INDEX "refund_requests_status_idx" ON "refund_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "refund_requests_user_idx" ON "refund_requests" USING btree ("requested_by_user_id");