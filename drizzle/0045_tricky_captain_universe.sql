CREATE TABLE "category_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"voter_key" text NOT NULL,
	"category_slug" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "category_requests_voter_cat_idx" ON "category_requests" USING btree ("voter_key","category_slug");--> statement-breakpoint
CREATE INDEX "category_requests_cat_idx" ON "category_requests" USING btree ("category_slug");