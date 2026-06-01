CREATE TABLE "buyer_payment_methods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"provider_customer_id" text NOT NULL,
	"provider_payment_method_id" text NOT NULL,
	"brand" text,
	"last4" text,
	"exp_month" integer,
	"exp_year" integer,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "buyer_payment_methods" ADD CONSTRAINT "buyer_payment_methods_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "buyer_payment_methods_user_idx" ON "buyer_payment_methods" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "buyer_payment_methods_default_idx" ON "buyer_payment_methods" USING btree ("user_id","is_default");--> statement-breakpoint
CREATE INDEX "buyer_payment_methods_provider_idx" ON "buyer_payment_methods" USING btree ("provider","provider_payment_method_id");