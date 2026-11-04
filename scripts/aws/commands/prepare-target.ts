/**
 * prepare-target: make a fresh RDS database ready for the Drizzle
 * migrations, as the RDS master user. Idempotent; the Node equivalent of
 * infra/aws/bootstrap-db.sql, so no psql is needed.
 *
 *   • the app role from TARGET_DATABASE_URL (haat_app), LOGIN, with that
 *     URL's password (sent as a SCRAM verifier, never in plain text);
 *   • membership of that role for the master (RDS's master is not a true
 *     superuser and must be a member to hand ownership over);
 *   • schema "extensions"; vector in public, pgcrypto and uuid-ossp in
 *     extensions, as on Supabase; search_path "$user", public, extensions;
 *   • NOLOGIN placeholders anon / authenticated / service_role, so the
 *     migrations' Supabase-flavoured REVOKEs apply;
 *   • ownership of the public schema and the database to the app role.
 */

import { assertSafeTargets, describeDbUrl, parseDbUrl, requireKeys } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { PLACEHOLDER_ROLES } from "../lib/migration-scan";
import { errorMessage, openTarget, type Sql, scalar } from "../lib/pg";
import { formatTable } from "../lib/report";
import { assertScramSafePassword, scramSha256Verifier } from "../lib/scram";
import { quoteIdent, quoteLiteral } from "../lib/sql";

const EXTENSIONS: ReadonlyArray<readonly [string, string]> = [
  ["vector", "public"],
  ["pgcrypto", "extensions"],
  ["uuid-ossp", "extensions"],
];

async function canLogin(url: string): Promise<boolean> {
  const probe = openTarget(url, "haat-migrate-probe");
  try {
    await probe.unsafe("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end({ timeout: 5 });
  }
}

async function exists(db: Sql, query: string, params: unknown[]): Promise<boolean> {
  return (await scalar(db, query, params)) !== null;
}

export async function prepareTargetCommand(ctx: Ctx): Promise<number> {
  const { env } = ctx;
  requireKeys(env, ["TARGET_ADMIN_DATABASE_URL", "TARGET_DATABASE_URL"], "prepare-target");
  assertSafeTargets({
    source: env.SOURCE_DATABASE_URL,
    targets: [env.TARGET_ADMIN_DATABASE_URL, env.TARGET_DATABASE_URL],
  });
  const app = parseDbUrl(env.TARGET_DATABASE_URL);
  if (!/^[a-z_][a-z0-9_]*$/.test(app.user)) {
    throw new Error(
      `App role name "${app.user}" must be lowercase letters, digits and underscores.`,
    );
  }
  assertScramSafePassword(app.password);
  const role = quoteIdent(app.user);
  const database = quoteIdent(app.database);

  const admin = openTarget(env.TARGET_ADMIN_DATABASE_URL, "haat-migrate-prepare", ctx.verbose);
  const steps: string[][] = [];
  const step = (what: string, result: string) => {
    steps.push([what, result]);
    log(`  ${what}: ${result}`);
  };
  try {
    heading(`Prepare ${describeDbUrl(env.TARGET_ADMIN_DATABASE_URL)}`);
    const versionNum = Number(await scalar(admin, "SHOW server_version_num"));
    log(`server ${await scalar(admin, "SHOW server_version")} (${versionNum})`);
    log(`connected as ${await scalar(admin, "SELECT current_user")}`);
    log(
      `vector available: ${(await scalar(admin, "SELECT default_version FROM pg_available_extensions WHERE name = 'vector'")) ?? "NOT AVAILABLE"}`,
    );

    // 1. App role.
    const roleExists = await exists(admin, "SELECT 1 FROM pg_roles WHERE rolname = $1", [app.user]);
    if (!roleExists) {
      await admin.unsafe(
        `CREATE ROLE ${role} LOGIN PASSWORD ${quoteLiteral(scramSha256Verifier(app.password))}`,
      );
      step(`role ${app.user}`, "created (LOGIN)");
    } else if (await canLogin(env.TARGET_DATABASE_URL)) {
      step(`role ${app.user}`, "exists; the env password already works");
    } else {
      await admin.unsafe(
        `ALTER ROLE ${role} WITH LOGIN PASSWORD ${quoteLiteral(scramSha256Verifier(app.password))}`,
      );
      step(`role ${app.user}`, "exists; password set to the env value");
    }

    // 2. Master's membership (PG16+ grants carry INHERIT/SET options).
    try {
      await admin.unsafe(
        versionNum >= 160000
          ? `GRANT ${role} TO CURRENT_USER WITH INHERIT TRUE, SET TRUE`
          : `GRANT ${role} TO CURRENT_USER`,
      );
    } catch (e) {
      log(`  (GRANT with options refused: ${errorMessage(e)}; retrying the plain form)`);
      await admin.unsafe(`GRANT ${role} TO CURRENT_USER`);
    }
    const member = await scalar(admin, "SELECT pg_has_role(current_user, $1, 'USAGE')::text", [
      app.user,
    ]);
    step(`master member of ${app.user}`, member === "true" ? "yes (inherits)" : "NO");
    if (member !== "true") throw new Error(`The master user does not inherit ${app.user}.`);

    // 3-4. Extensions schema and extensions.
    await admin.unsafe("CREATE SCHEMA IF NOT EXISTS extensions");
    await admin.unsafe(`GRANT USAGE ON SCHEMA extensions TO ${role}`);
    step("schema extensions", "present; usage granted");
    for (const [ext, schema] of EXTENSIONS) {
      const current = await scalar(
        admin,
        "SELECT extnamespace::regnamespace::text FROM pg_extension WHERE extname = $1",
        [ext],
      );
      if (current && current !== schema) {
        step(`extension ${ext}`, `WARNING: installed in ${current}, expected ${schema}`);
        continue;
      }
      await admin.unsafe(
        `CREATE EXTENSION IF NOT EXISTS ${quoteIdent(ext)} WITH SCHEMA ${quoteIdent(schema)}`,
      );
      const version = await scalar(
        admin,
        "SELECT extversion FROM pg_extension WHERE extname = $1",
        [ext],
      );
      step(`extension ${ext}`, `${version} in ${schema}${current ? "" : " (created)"}`);
    }
    await admin.unsafe(`ALTER DATABASE ${database} SET search_path = "$user", public, extensions`);
    step("search_path", '"$user", public, extensions (database default, as on Supabase)');

    // 5. Placeholder roles.
    for (const r of PLACEHOLDER_ROLES) {
      const canLoginNow = await scalar(
        admin,
        "SELECT rolcanlogin::text FROM pg_roles WHERE rolname = $1",
        [r],
      );
      if (canLoginNow === null) {
        await admin.unsafe(`CREATE ROLE ${quoteIdent(r)} NOLOGIN`);
        step(`role ${r}`, "created NOLOGIN");
      } else if (canLoginNow === "true") {
        await admin.unsafe(`ALTER ROLE ${quoteIdent(r)} NOLOGIN`);
        step(`role ${r}`, "existed with LOGIN; now NOLOGIN");
      } else {
        step(`role ${r}`, "exists NOLOGIN");
      }
    }

    // 6. Ownership (schema first, while the master may still own the database).
    await admin.unsafe(`ALTER SCHEMA public OWNER TO ${role}`);
    await admin.unsafe(`ALTER DATABASE ${database} OWNER TO ${role}`);
    const owner = await scalar(
      admin,
      "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()",
    );
    const schemaOwner = await scalar(
      admin,
      "SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = 'public'",
    );
    step("owners", `database ${owner}, schema public ${schemaOwner}`);

    // 7. Can copy-db switch off FK triggers during the load?
    let replica = "permitted: copy-db loads with FK triggers off";
    try {
      await admin.unsafe("SET session_replication_role = replica");
      await admin.unsafe("RESET session_replication_role");
    } catch (e) {
      replica = `refused (${errorMessage(e)}): copy-db will load in FK order instead`;
    }
    step("session_replication_role", replica);

    const ok = await canLogin(env.TARGET_DATABASE_URL);
    step(`login as ${app.user}`, ok ? "works" : "FAILS");
    heading("Summary");
    log(formatTable(["Step", "Result"], steps));
    return ok ? 0 : 1;
  } finally {
    await admin.end({ timeout: 5 });
  }
}
