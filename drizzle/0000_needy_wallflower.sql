CREATE TYPE "public"."business_type" AS ENUM('individual', 'proprietorship', 'partnership', 'llp', 'pvt_ltd');--> statement-breakpoint
CREATE TYPE "public"."onboarding_method" AS ENUM('web_self', 'field_rep', 'whatsapp');--> statement-breakpoint
CREATE TYPE "public"."seller_tier" AS ENUM('new', 'verified', 'trade');--> statement-breakpoint
CREATE TYPE "public"."user_type" AS ENUM('buyer', 'seller', 'b2b_buyer', 'admin', 'support', 'field_rep');--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" uuid,
	"ip" text,
	"user_agent" text,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"account_holder_name" text NOT NULL,
	"ifsc" text NOT NULL,
	"account_number_encrypted" text NOT NULL,
	"account_number_last4" text NOT NULL,
	"bank_name" text,
	"verified" boolean DEFAULT false NOT NULL,
	"verified_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "bank_accounts_ifsc_format" CHECK ("bank_accounts"."ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$')
);
--> statement-breakpoint
CREATE TABLE "sellers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"business_name" text,
	"business_type" "business_type",
	"tier" "seller_tier" DEFAULT 'new' NOT NULL,
	"gst_number" text,
	"iec_code" text,
	"pan_number" text,
	"aadhaar_verified" boolean DEFAULT false NOT NULL,
	"gst_verified" boolean DEFAULT false NOT NULL,
	"iec_verified" boolean DEFAULT false NOT NULL,
	"bank_account_id" uuid,
	"city" text,
	"state" text,
	"pincode" text,
	"category_primary" text,
	"category_secondary" text[],
	"languages_spoken" text[],
	"onboarding_method" "onboarding_method" DEFAULT 'web_self' NOT NULL,
	"onboarded_by_user_id" uuid,
	"story_published" boolean DEFAULT false NOT NULL,
	"trust_score" integer,
	"on_time_delivery_rate" double precision,
	"refund_rate" double precision,
	"avg_rating" double precision,
	"total_orders" integer DEFAULT 0 NOT NULL,
	"total_gmv_inr" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "sellers_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" "user_type" DEFAULT 'buyer' NOT NULL,
	"email" text,
	"phone" text,
	"name" text,
	"locale" text DEFAULT 'en' NOT NULL,
	"country_code" text,
	"preferred_currency" text,
	"marketing_opt_in" boolean DEFAULT false NOT NULL,
	"whatsapp_opt_in" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_onboarded_by_user_id_users_id_fk" FOREIGN KEY ("onboarded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "audit_logs_action_idx" ON "audit_logs" USING btree ("action");--> statement-breakpoint
CREATE INDEX "audit_logs_target_idx" ON "audit_logs" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "sellers_tier_idx" ON "sellers" USING btree ("tier");--> statement-breakpoint
CREATE INDEX "sellers_category_idx" ON "sellers" USING btree ("category_primary");--> statement-breakpoint
CREATE INDEX "sellers_state_idx" ON "sellers" USING btree ("state");--> statement-breakpoint
CREATE INDEX "users_type_idx" ON "users" USING btree ("type");--> statement-breakpoint
CREATE INDEX "users_country_idx" ON "users" USING btree ("country_code");