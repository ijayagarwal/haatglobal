#!/usr/bin/env tsx
/**
 * Promote a user to admin so they can access /admin/*.
 *
 * Usage:
 *   $env:DIRECT_URL = "<prod-pooler-session-url>"
 *   npx tsx scripts/promote-to-admin.ts <email>
 *   Remove-Item Env:\DIRECT_URL
 *
 * Example:
 *   npx tsx scripts/promote-to-admin.ts jay@ganges.world
 *
 * Prerequisite: the user must have signed up already (so a row
 * exists in the public.users table). The script fails loudly if
 * the email isn't found.
 *
 * Safe to re-run — sets type='admin' regardless of current value,
 * and prints the before/after type so you see what changed.
 */

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { users } from "@/lib/db/schema";

const email = process.argv[2];
if (!email) {
  console.error("Usage: npx tsx scripts/promote-to-admin.ts <email>");
  process.exit(1);
}

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL or DATABASE_URL is required.");
  process.exit(1);
}

const client = postgres(url, { prepare: false, max: 1 });
const db = drizzle(client);

async function main() {
  const [existing] = await db
    .select({ id: users.id, email: users.email, type: users.type })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!existing) {
    console.error(`\nNo user found with email "${email}".`);
    console.error("Sign up at https://haatglobal.com/signup first, then re-run.");
    await client.end();
    process.exit(1);
  }

  if (existing.type === "admin") {
    console.log(`\n${email} is already admin — nothing to do.`);
    await client.end();
    return;
  }

  await db.update(users).set({ type: "admin" }).where(eq(users.id, existing.id));

  console.log(`\nPromoted ${email}`);
  console.log(`  before: type=${existing.type}`);
  console.log(`  after:  type=admin`);
  console.log(`\nVisit https://haatglobal.com/admin — you're in.`);

  await client.end();
}

main().catch((err) => {
  console.error("Promotion failed:", err);
  process.exit(1);
});
