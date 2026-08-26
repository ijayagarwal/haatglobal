#!/usr/bin/env node
/**
 * Row Level Security — audit and apply.
 *
 *   node scripts/rls.mjs check              report gaps; exit 1 if any
 *   node scripts/rls.mjs apply              enable RLS on every public table
 *   node scripts/rls.mjs apply --revoke     also revoke anon/authenticated grants
 *   node scripts/rls.mjs apply --dry-run    print the statements, change nothing
 *
 * WHY THIS MATTERS HERE
 * ---------------------
 * The app reads and writes through Drizzle over a direct Postgres connection
 * as the `postgres` role, which has BYPASSRLS. So RLS is not what protects the
 * application's own queries, and turning it on changes nothing about how the
 * app behaves.
 *
 * What it protects is the other door. Supabase exposes the `public` schema
 * through PostgREST, and by default grants `anon` and `authenticated` on
 * tables created in it. `NEXT_PUBLIC_SUPABASE_ANON_KEY` is — by design —
 * shipped inside the client bundle, so it is public. Put those two facts
 * together and every table without RLS is readable by anyone who opens the
 * site, views source, and issues one HTTP request:
 *
 *     GET https://<project>.supabase.co/rest/v1/bank_accounts
 *     apikey: <the key from the bundle>
 *
 * That is the exposure this closes. `check` reports the real state of both
 * halves — RLS flags and role grants — rather than assuming either.
 *
 * WHAT APPLY DOES NOT DO
 * ----------------------
 * It never issues FORCE ROW LEVEL SECURITY. FORCE applies policies to the
 * table owner too, and the table owner is the role the application connects
 * as. Forcing would take the whole app offline in exactly the way a
 * default-deny posture is supposed to prevent.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

const ROOT = process.cwd();

// drizzle-kit loads .env.local explicitly and so do we — this runs outside Next.
function loadEnv() {
  try {
    const raw = readFileSync(join(ROOT, ".env.local"), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const [, key, valueRaw] = m;
      if (process.env[key]) continue;
      process.env[key] = valueRaw.replace(/^["']|["']$/g, "");
    }
  } catch {
    // No .env.local — fall back to the ambient environment.
  }
}

loadEnv();

const URL_ = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!URL_) {
  console.error(
    "DIRECT_URL or DATABASE_URL must be set (check .env.local). Nothing to connect to.",
  );
  process.exit(2);
}

const mode = process.argv[2] ?? "check";
const flags = new Set(process.argv.slice(3));
const dryRun = flags.has("--dry-run");
const revoke = flags.has("--revoke");

const sql = postgres(URL_, { prepare: false, max: 1, onnotice: () => {} });

/** Roles PostgREST authenticates as. These are the ones the internet can reach. */
const PUBLIC_ROLES = ["anon", "authenticated"];

async function tableState() {
  return sql`
    select c.relname as table_name,
           c.relrowsecurity as rls_enabled,
           c.relforcerowsecurity as rls_forced,
           (select count(*)::int from pg_policy p where p.polrelid = c.oid) as policy_count
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname
  `;
}

async function grantState() {
  return sql`
    select table_name, grantee, string_agg(distinct privilege_type, ', ' order by privilege_type) as privileges
    from information_schema.role_table_grants
    where table_schema = 'public' and grantee = any(${PUBLIC_ROLES})
    group by table_name, grantee
    order by table_name, grantee
  `;
}

async function currentRole() {
  const [row] = await sql`
    select current_user as name, r.rolsuper, r.rolbypassrls
    from pg_roles r where r.rolname = current_user
  `;
  return row;
}

async function check() {
  const [tables, grants, role] = await Promise.all([tableState(), grantState(), currentRole()]);

  const missing = tables.filter((t) => !t.rls_enabled);
  const granted = grants.filter((g) => g.privileges && g.privileges.length > 0);

  console.log(`\nConnected as: ${role.name}`);
  console.log(
    `  bypasses RLS: ${role.rolbypassrls || role.rolsuper ? "yes" : "NO"}${
      role.rolsuper ? " (superuser)" : ""
    }`,
  );
  console.log(`\nTables in public: ${tables.length}`);
  console.log(`  RLS enabled:     ${tables.length - missing.length}`);
  console.log(`  RLS missing:     ${missing.length}`);

  if (missing.length > 0) {
    console.log("\nTables WITHOUT row level security:");
    for (const t of missing) console.log(`  - ${t.table_name}`);
  }

  if (granted.length > 0) {
    console.log(`\nTables granted to anon/authenticated: ${granted.length} grant rows.`);
    console.log("These are reachable over PostgREST with the public anon key unless RLS");
    console.log("denies them. RLS alone is enough; --revoke removes the grants as well.");
    const sample = granted.slice(0, 12);
    for (const g of sample) {
      console.log(`  - ${g.table_name} → ${g.grantee}: ${g.privileges}`);
    }
    if (granted.length > sample.length) {
      console.log(`  … and ${granted.length - sample.length} more`);
    }
  }

  const forced = tables.filter((t) => t.rls_forced);
  if (forced.length > 0) {
    // FORCE applies policies to the owner, which is the role the app connects
    // as. If this ever shows up, the app is about to stop seeing its own data.
    console.log("\nWARNING — FORCE ROW LEVEL SECURITY is set on:");
    for (const t of forced) console.log(`  ! ${t.table_name}`);
  }

  if (missing.length === 0) {
    console.log("\nrls-guard passed — every public table has row level security enabled.\n");
    return 0;
  }
  console.log(`\nrls-guard FAILED — ${missing.length} table(s) unprotected.`);
  console.log("Run: npm run db:rls:apply\n");
  return 1;
}

async function apply() {
  const role = await currentRole();

  // Preflight. Enabling RLS while connected as a role that does NOT bypass it
  // would leave the application unable to read its own data — every query
  // would return zero rows, silently, with no error. Refuse rather than risk
  // it.
  if (!role.rolbypassrls && !role.rolsuper) {
    console.error(`\nRefusing to apply.\n`);
    console.error(`Connected as "${role.name}", which does NOT bypass RLS.`);
    console.error(
      `Enabling RLS now would make every application query return zero rows —\n` +
        `silently, with no error, because that is what a default-deny policy does.\n`,
    );
    console.error(`Connect as the Supabase \`postgres\` role (DIRECT_URL) and run this again.\n`);
    return 2;
  }

  const tables = await tableState();
  const todo = tables.filter((t) => !t.rls_enabled);

  if (todo.length === 0 && !revoke) {
    console.log("\nEvery public table already has RLS enabled. Nothing to do.\n");
    return 0;
  }

  console.log(`\nConnected as ${role.name} (bypasses RLS — the app keeps working).`);
  console.log(`Enabling RLS on ${todo.length} table(s).${dryRun ? " [dry run]" : ""}\n`);

  for (const t of todo) {
    const stmt = `alter table public."${t.table_name}" enable row level security;`;
    console.log(`  ${stmt}`);
    if (!dryRun) await sql.unsafe(stmt);
  }

  if (revoke) {
    console.log(`\nRevoking anon/authenticated grants.${dryRun ? " [dry run]" : ""}`);
    console.log(
      "Note: after this, any future policy also needs an explicit GRANT — a\n" +
        "policy without one still denies, which is a confusing way to debug.\n",
    );
    for (const t of tables) {
      const stmt = `revoke all on public."${t.table_name}" from anon, authenticated;`;
      console.log(`  ${stmt}`);
      if (!dryRun) await sql.unsafe(stmt);
    }
    const defaults = `alter default privileges in schema public revoke all on tables from anon, authenticated;`;
    console.log(`  ${defaults}`);
    if (!dryRun) await sql.unsafe(defaults);
  }

  if (dryRun) {
    console.log("\nDry run — nothing was changed.\n");
    return 0;
  }

  const after = await tableState();
  const stillMissing = after.filter((t) => !t.rls_enabled);
  if (stillMissing.length > 0) {
    console.error(`\nStill unprotected after apply: ${stillMissing.map((t) => t.table_name)}\n`);
    return 1;
  }

  console.log(`\nDone. All ${after.length} public tables now have RLS enabled.`);
  console.log("No policies exist, which means default-deny for anon/authenticated.");
  console.log("The application is unaffected: it connects as a role that bypasses RLS.\n");
  return 0;
}

try {
  const code = mode === "apply" ? await apply() : await check();
  await sql.end();
  process.exit(code);
} catch (err) {
  console.error("\nrls script failed:", err instanceof Error ? err.message : err);
  await sql.end().catch(() => {});
  process.exit(2);
}
