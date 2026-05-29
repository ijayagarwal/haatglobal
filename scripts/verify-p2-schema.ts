/**
 * One-shot verifier for P2.C001-005 schema:
 *  - pgvector extension is installed
 *  - categories table has 12 seeded rows
 *  - products / product_variants / product_media / seller_stories tables exist
 *  - products.search_embedding is type vector(1536)
 *
 * Not a test; just a fast sanity check for the checkpoint.
 */

import { config } from "dotenv";
import postgres from "postgres";

config({ path: ".env.local" });

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw new Error("DIRECT_URL or DATABASE_URL required");

const sql = postgres(url, { max: 1, prepare: false });

const expectedTables = [
  "categories",
  "products",
  "product_variants",
  "product_media",
  "seller_stories",
];

async function main() {
  // pgvector
  const [{ installed_version }] = await sql<{ installed_version: string | null }[]>`
    SELECT installed_version FROM pg_available_extensions WHERE name = 'vector'
  `;
  console.log(
    `pgvector:        ${installed_version ? `installed (${installed_version})` : "NOT installed"}`,
  );

  // tables
  for (const t of expectedTables) {
    const [{ exists }] = await sql<{ exists: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = ${t}
      ) AS exists
    `;
    console.log(`${t.padEnd(17)}${exists ? "✓" : "✗"}`);
  }

  // vector column type
  const [vec] = await sql<{ data_type: string; udt_name: string }[]>`
    SELECT data_type, udt_name FROM information_schema.columns
    WHERE table_schema='public' AND table_name='products' AND column_name='search_embedding'
  `;
  console.log(`search_embedding: ${vec ? `${vec.data_type} (${vec.udt_name})` : "missing"}`);

  // category count
  const [{ n }] = await sql<
    { n: number }[]
  >`SELECT count(*)::int AS n FROM categories WHERE active`;
  console.log(`categories seed:  ${n} active rows`);

  await sql.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
