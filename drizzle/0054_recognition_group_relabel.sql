--> Relabel the recognition strip groups.
--
-- The old set claimed haat was "built with" or "part of" these organisations.
-- That was wrong: they are companies haat received grants from, was supported
-- by, or was featured at. Saying "Built with Supabase" when the truth is
-- "Supported by Supabase" is a claim someone eventually checks.
--
-- Postgres cannot drop a value from an enum in use, so the type is recreated.
-- The column is parked as text for the duration, which is also the window in
-- which existing rows are remapped onto the new vocabulary.

ALTER TABLE "recognition_logos" ALTER COLUMN "group" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "recognition_logos" ALTER COLUMN "group" DROP DEFAULT;--> statement-breakpoint
DROP TYPE "public"."recognition_group";--> statement-breakpoint
CREATE TYPE "public"."recognition_group" AS ENUM('part_of', 'built_with', 'grant_from', 'supported_by', 'backed_by', 'featured_in');--> statement-breakpoint

-- Remap while the column is still text. Both legacy values collapse to
-- "supported_by" — the honest, least-overclaiming reading of what these
-- organisations did. The admin can promote individual rows to "grant_from",
-- "backed_by" or "featured_in" at /admin/homepage where that's accurate.
UPDATE "recognition_logos" SET "group" = 'supported_by' WHERE "group" IN ('built_with', 'part_of');--> statement-breakpoint

ALTER TABLE "recognition_logos" ALTER COLUMN "group" SET DATA TYPE "public"."recognition_group" USING "group"::"public"."recognition_group";--> statement-breakpoint
ALTER TABLE "recognition_logos" ALTER COLUMN "group" SET DEFAULT 'supported_by'::"public"."recognition_group";
