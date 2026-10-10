ALTER TABLE "products" ALTER COLUMN "length_cm" SET DATA TYPE numeric(10, 2);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "width_cm" SET DATA TYPE numeric(10, 2);--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "height_cm" SET DATA TYPE numeric(10, 2);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "weight_value" numeric(14, 4);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "weight_unit" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "dimension_unit" text;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_weight_unit_check" CHECK ("products"."weight_unit" IS NULL OR "products"."weight_unit" IN ('g', 'kg', 'mg', 'ct', 'oz', 'lb'));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_dimension_unit_check" CHECK ("products"."dimension_unit" IS NULL OR "products"."dimension_unit" IN ('cm', 'mm', 'in'));--> statement-breakpoint
-- Backfill: existing listings were entered in whole grams and centimetres —
-- record that, so they read back exactly as before.
UPDATE "products" SET "weight_value" = "weight_g", "weight_unit" = 'g'
  WHERE "weight_g" IS NOT NULL AND "weight_value" IS NULL;--> statement-breakpoint
UPDATE "products" SET "dimension_unit" = 'cm'
  WHERE "dimension_unit" IS NULL
    AND ("length_cm" IS NOT NULL OR "width_cm" IS NOT NULL OR "height_cm" IS NOT NULL);
