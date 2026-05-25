import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// drizzle-kit runs outside Next, so load .env.local explicitly. Statements run
// after imports resolve, so process.env is populated before defineConfig reads.
config({ path: ".env.local" });

// Prefer the direct (5432) connection for migrations; fall back to DATABASE_URL.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  throw new Error("DIRECT_URL or DATABASE_URL must be set for drizzle-kit (check .env.local).");
}

export default defineConfig({
  schema: "./lib/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  casing: "snake_case",
  // Only manage the public schema. Supabase owns auth/storage/etc — we
  // reference auth.users for FKs but must never create/drop that schema.
  schemaFilter: ["public"],
  verbose: true,
  strict: true,
});
