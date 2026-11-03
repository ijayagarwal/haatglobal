/**
 * import-auth: copy Supabase's accounts into Better Auth's tables on RDS
 * (ADR-014). Runbook: docs/runbooks/aws-cutover.md, steps A7 and B5.
 *
 *   npx tsx scripts/aws/import-auth.ts --env .env.aws [--dry-run] [--from-backup <dir>] [--verbose]
 *
 * Source: auth.users and auth.identities, read either from
 * SOURCE_DATABASE_URL (Supabase, one read-only snapshot) or from a backup
 * folder written by backup-prod.cjs (db-manifest.json,
 * db/auth.users.copy, db/auth.identities.copy). Target: TARGET_DATABASE_URL
 * (RDS, as haat_app), where migration 0065 created auth_users and
 * auth_accounts. The mapping is scripts/aws/lib/auth-mapping.ts.
 *
 * One target transaction:
 *   lock auth_users + auth_accounts → refuse if anyone has signed in on the
 *   target (a session row: the app is live there, and an import would undo
 *   what users changed) → refuse if an imported email belongs to
 *   another id there → upsert users by id → upsert accounts by provider and
 *   account id → re-read both tables and check every row, the counts per
 *   provider, and that every profile of an imported user has an account →
 *   COMMIT, or ROLLBACK on any mismatch (the target is then unchanged).
 * After the commit, the same checks run again in a fresh read-only
 * transaction.
 *
 * Re-runnable: rows already equal to the source are left alone, so the
 * rehearsal import and the cutover import (after copy-db
 * --reset-target-only) are the same command. Only auth_users and
 * auth_accounts are written.
 *
 * --dry-run reads the source and prints the plan, the counts and three
 * redacted samples. It never connects to the target. Nothing this script
 * prints holds a password hash or a full email address.
 *
 * Exit codes: 0 = GO, 1 = NO-GO or failure, 2 = usage.
 */

import { lookup } from "node:dns/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  buildImportPlan,
  countsTable,
  emailConflicts,
  type ImportAccount,
  type ImportArgs,
  type ImportPlan,
  type ImportUser,
  liveTargetReason,
  parseImportArgs,
  plannedByProvider,
  resolveImportConfig,
  SOURCE_IDENTITIES_SQL,
  SOURCE_RECOUNT_SQL,
  SOURCE_USERS_SQL,
  type SourceData,
  sampleLines,
  sourceChecks,
  sourceFromBackup,
  sourceIdentityFromRecord,
  sourceRecountFromRow,
  sourceUserFromRecord,
  TARGET_ACCOUNTS_SQL,
  TARGET_LOCK_SQL,
  TARGET_PROFILES_SQL,
  TARGET_PROVIDER_COUNTS_SQL,
  TARGET_SESSION_COUNT_SQL,
  TARGET_TABLES_SQL,
  TARGET_USER_COUNT_SQL,
  TARGET_USERS_SQL,
  type TargetSnapshot,
  UPSERT_ACCOUNTS_SQL,
  UPSERT_USERS_SQL,
  verifyTarget,
} from "./lib/auth-mapping";
import { describeDbUrl, loadEnvFile, parseDbUrl } from "./lib/config";
import { heading, log } from "./lib/context";
import {
  applySessionSettings,
  errorMessage,
  openReadOnly,
  openTarget,
  type Tx,
  withReadOnlySnapshot,
} from "./lib/pg";
import {
  type CheckResult,
  formatDuration,
  formatGoNoGo,
  formatTable,
  overallVerdict,
} from "./lib/report";

const APP_NAME = "haat-import-auth";

const USAGE = [
  "usage: npx tsx scripts/aws/import-auth.ts --env <file> [--dry-run] [--from-backup <dir>] [--verbose]",
  "",
  "  --env <file>         SOURCE_DATABASE_URL and TARGET_DATABASE_URL (scripts/aws/env.example)",
  "  --dry-run            read the source, print the plan and 3 redacted samples; never touch the target",
  "  --from-backup <dir>  read auth.users / auth.identities from a backup folder instead of Supabase",
  "  --verbose            list every skipped user and server notice",
  "",
  "runbook: docs/runbooks/aws-cutover.md (A7, B5)",
].join("\n");

type Rows<T> = T[];

async function readSourceDb(url: string, verbose: boolean): Promise<SourceData> {
  const sql = openReadOnly(url, APP_NAME, verbose);
  try {
    return await withReadOnlySnapshot(sql, async (tx) => {
      const [{ now }] = (await tx.unsafe("SELECT now()::text AS now")) as unknown as Rows<{
        now: string;
      }>;
      const users = (await tx.unsafe(SOURCE_USERS_SQL)) as unknown as Rows<
        Record<string, string | null>
      >;
      const identities = (await tx.unsafe(SOURCE_IDENTITIES_SQL)) as unknown as Rows<
        Record<string, string | null>
      >;
      const [recount] = (await tx.unsafe(SOURCE_RECOUNT_SQL)) as unknown as Rows<
        Record<string, unknown>
      >;
      return {
        label: `${describeDbUrl(url)} (snapshot ${now})`,
        snapshotAt: now,
        users: users.map((r, i) => sourceUserFromRecord(r, i + 1)),
        identities: identities.map((r, i) => sourceIdentityFromRecord(r, i + 1)),
        recount: sourceRecountFromRow(recount),
        manifest: null,
      };
    });
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function readIfExists(path: string): Buffer | null {
  return existsSync(path) ? readFileSync(path) : null;
}

function readSourceBackup(dir: string): SourceData {
  return sourceFromBackup(
    {
      manifestText: readIfExists(join(dir, "db-manifest.json"))?.toString("utf8") ?? null,
      usersCopy: readIfExists(join(dir, "db", "auth.users.copy")),
      identitiesCopy: readIfExists(join(dir, "db", "auth.identities.copy")),
    },
    dir,
  );
}

/**
 * Beyond the hostname check in resolveImportConfig: refuse a target that
 * resolves to the same address and port as the source (an IP or an alias
 * for the same server). An unresolvable name is left to the connection.
 */
async function assertDistinctServers(sourceUrl: string | null, targetUrl: string): Promise<void> {
  if (!sourceUrl) return;
  const s = parseDbUrl(sourceUrl);
  const t = parseDbUrl(targetUrl);
  if (s.port !== t.port) return;
  const addresses = async (host: string) => {
    try {
      return (await lookup(host, { all: true })).map((a) => a.address);
    } catch {
      return [];
    }
  };
  const [sa, ta] = await Promise.all([addresses(s.host), addresses(t.host)]);
  const shared = sa.find((a) => ta.includes(a));
  if (shared) {
    throw new Error(
      `Refusing: source and target resolve to the same server (${shared}:${t.port}). Nothing was written.`,
    );
  }
}

function printPlan(plan: ImportPlan, verbose: boolean): void {
  const planned = plannedByProvider(plan);
  const skippedBy = (reason: string) => plan.skipped.filter((s) => s.reason === reason).length;
  log(
    formatTable(
      ["Item", "Value"],
      [
        ["snapshot", plan.snapshotAt],
        [
          "source rows",
          `auth.users ${plan.sourceUserIds.length}, auth.identities ${plan.sourceIdentityCount}`,
        ],
        [
          "users to import",
          `${plan.users.length} (email unconfirmed ${plan.unverified}, seller intent ${plan.sellerIntent}, magic link only ${plan.magicLinkOnly})`,
        ],
        [
          "skipped users",
          `${plan.skipped.length} (deleted ${skippedBy("deleted")}, sso ${skippedBy("sso")}, anonymous ${skippedBy("anonymous")}, no email ${skippedBy("no-email")})`,
        ],
        [
          "credential accounts",
          `${planned.credential} (bcrypt ${plan.credential.bcrypt}, other ${plan.credential.other})`,
        ],
        ["google accounts", String(planned.google)],
        ["bans", `${plan.bannedActive.length} active (not carried), ${plan.bannedExpired} expired`],
        ["timestamps filled", String(plan.timestampFallbacks)],
        [
          "not imported",
          `email identities ${plan.identities.email} (the credential account replaces them), sessions, refresh tokens`,
        ],
      ],
    ),
  );
  if (verbose) {
    for (const s of plan.skipped) log(`  skipped ${s.id}: ${s.reason}`);
    for (const id of plan.bannedActive) log(`  active ban, not carried: ${id}`);
  }
}

async function loadTarget(tx: Tx, hasProfiles: boolean): Promise<TargetSnapshot> {
  const users = (await tx.unsafe(TARGET_USERS_SQL)) as unknown as Rows<ImportUser>;
  const accounts = (await tx.unsafe(TARGET_ACCOUNTS_SQL)) as unknown as Rows<ImportAccount>;
  const [count] = (await tx.unsafe(TARGET_USER_COUNT_SQL)) as unknown as Rows<{ n: number }>;
  const providers = (await tx.unsafe(TARGET_PROVIDER_COUNTS_SQL)) as unknown as Rows<{
    provider_id: string;
    n: number;
  }>;
  const profiles = hasProfiles
    ? [
        ...((await tx.unsafe(TARGET_PROFILES_SQL)) as unknown as Rows<{
          id: string;
          email: string | null;
        }>),
      ]
    : null;
  return {
    users: [...users],
    accounts: [...accounts],
    userCount: Number(count.n),
    byProvider: Object.fromEntries(providers.map((p) => [p.provider_id, Number(p.n)])),
    profileIds: profiles ? profiles.map((r) => r.id) : null,
    profileEmailOwner: new Map(
      (profiles ?? []).flatMap((r) => (r.email === null ? [] : [[r.email, r.id] as const])),
    ),
  };
}

/** Thrown inside the transaction to roll it back while keeping the report. */
class Rollback extends Error {
  constructor(
    readonly reason: string,
    readonly lines: string[],
  ) {
    super(reason);
  }
}

type ImportOutcome = {
  written: string[];
  inTransaction: CheckResult[];
  afterCommit: CheckResult[];
  target: TargetSnapshot;
};

function writeSummary(table: string, planned: number, returned: Rows<{ inserted: boolean }>) {
  const inserted = returned.filter((r) => r.inserted === true).length;
  const updated = returned.length - inserted;
  return [
    table,
    String(planned),
    String(inserted),
    String(updated),
    String(planned - returned.length),
  ];
}

async function importToTarget(
  url: string,
  plan: ImportPlan,
  verbose: boolean,
): Promise<ImportOutcome> {
  const sql = openTarget(url, APP_NAME, verbose);
  try {
    const committed = await sql.begin(async (tx) => {
      await applySessionSettings(tx, true);
      const [tables] = (await tx.unsafe(TARGET_TABLES_SQL)) as unknown as Rows<{
        auth_users: boolean;
        auth_accounts: boolean;
        auth_sessions: boolean;
        profiles: boolean;
      }>;
      if (!tables.auth_users || !tables.auth_accounts) {
        throw new Rollback("auth_users / auth_accounts do not exist on the target", [
          "Apply migration 0065_auth_tables first: npx tsx scripts/aws/migrate.ts schema --env .env.aws",
        ]);
      }
      await tx.unsafe(TARGET_LOCK_SQL);

      if (tables.auth_sessions) {
        const [sessions] = (await tx.unsafe(TARGET_SESSION_COUNT_SQL)) as unknown as Rows<{
          n: number;
        }>;
        const live = liveTargetReason(Number(sessions.n));
        if (live) {
          throw new Rollback(live, [
            "Before go-live (rehearsal, or cutover step B3): empty the auth tables with",
            "  npx tsx scripts/aws/migrate.ts copy-db --env .env.aws --yes --reset-target-only",
            "then run import-auth again. After go-live, never re-run it.",
          ]);
        }
      }

      const before = await loadTarget(tx, tables.profiles);
      const clashes = emailConflicts(plan.users, before.users);
      if (clashes.length > 0) {
        throw new Rollback(
          `${clashes.length} imported email(s) already belong to a different account on the target`,
          [
            formatTable(
              ["Email", "Supabase id", "Target id"],
              clashes.map((c) => [c.email, c.importId, c.targetId]),
            ),
            "",
            "These are accounts made on the target itself (for example rehearsal sign-ups).",
            "Empty the auth tables with: npx tsx scripts/aws/migrate.ts copy-db --env .env.aws --yes --reset-target-only",
            "then run import-auth again.",
          ],
        );
      }

      const users = (await tx.unsafe(UPSERT_USERS_SQL, [
        JSON.stringify(plan.users),
      ])) as unknown as Rows<{ inserted: boolean }>;
      const accounts = (await tx.unsafe(UPSERT_ACCOUNTS_SQL, [
        JSON.stringify(plan.accounts),
      ])) as unknown as Rows<{ inserted: boolean }>;
      const written = [
        formatTable(
          ["Table", "Planned", "Inserted", "Updated", "Unchanged"],
          [
            writeSummary("auth_users", plan.users.length, users),
            writeSummary("auth_accounts", plan.accounts.length, accounts),
          ],
        ),
      ];

      const after = await loadTarget(tx, tables.profiles);
      const results = verifyTarget(plan, after);
      if (overallVerdict(results) === "NO-GO") {
        throw new Rollback("the imported rows do not match the source", [
          ...written,
          "",
          countsTable(plan, null, after),
          "",
          formatGoNoGo(results),
        ]);
      }
      return { written, inTransaction: results, target: after, hasProfiles: tables.profiles };
    });

    const afterCommit = await sql.begin("read only", async (tx) => {
      await applySessionSettings(tx, true);
      return verifyTarget(plan, await loadTarget(tx, committed.hasProfiles));
    });
    return {
      written: committed.written,
      inTransaction: committed.inTransaction,
      afterCommit,
      target: committed.target,
    };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function run(args: Extract<ImportArgs, { help: false }>): Promise<number> {
  const started = Date.now();
  const env = loadEnvFile(args.envPath);
  const config = resolveImportConfig(env, args);
  if (!args.dryRun) {
    await assertDistinctServers(env.SOURCE_DATABASE_URL ?? null, config.target as string);
  }

  heading(args.dryRun ? "import-auth: DRY RUN" : "import-auth");
  log(
    `source: ${config.source.kind === "db" ? `${describeDbUrl(config.source.url)} (read-only)` : `backup folder ${config.source.dir}`}`,
  );
  log(
    `target: ${config.target ? describeDbUrl(config.target) : "(none)"}${args.dryRun ? " - not contacted in a dry run" : ""}`,
  );

  const source =
    config.source.kind === "db"
      ? await readSourceDb(config.source.url, args.verbose)
      : readSourceBackup(config.source.dir);
  log(`read: ${source.label}`);
  const plan = buildImportPlan(source.users, source.identities, { snapshotAt: source.snapshotAt });

  heading("Plan");
  printPlan(plan, args.verbose);

  heading("Source checks");
  const checks = sourceChecks(plan, source);
  log(formatGoNoGo(checks));
  if (overallVerdict(checks) === "NO-GO") {
    log("\nNO-GO: the source has problems listed above. Nothing was written.");
    return 1;
  }

  const planned = plannedByProvider(plan);
  const totals = `${plan.users.length} users, ${planned.credential} credential, ${planned.google} google`;

  if (args.dryRun) {
    heading("Samples (redacted)");
    for (const line of sampleLines(plan)) log(line);
    heading("Counts");
    log(countsTable(plan, source.recount, null));
    log(`\n(${formatDuration(Date.now() - started)})`);
    log(`GO (dry run): ${totals} planned. Nothing written; the target was not contacted.`);
    return 0;
  }

  heading("Import (one transaction)");
  let outcome: ImportOutcome;
  try {
    outcome = await importToTarget(config.target as string, plan, args.verbose);
  } catch (e) {
    if (e instanceof Rollback) {
      for (const line of e.lines) log(line);
      log(`\nNO-GO: ${e.reason}. Rolled back: the target is unchanged.`);
      return 1;
    }
    throw e;
  }
  for (const line of outcome.written) log(line);

  heading("Verification (inside the transaction, before COMMIT)");
  log(formatGoNoGo(outcome.inTransaction));
  heading("Verification (after COMMIT, fresh read)");
  log(countsTable(plan, source.recount, outcome.target));
  log("");
  log(formatGoNoGo(outcome.afterCommit));
  log(`\n(${formatDuration(Date.now() - started)})`);
  if (overallVerdict(outcome.afterCommit) === "NO-GO") {
    log("NO-GO: committed, but the fresh read does not match. Investigate before going on.");
    return 1;
  }
  log(`GO: imported ${totals}.`);
  return 0;
}

async function main(): Promise<number> {
  let args: ImportArgs;
  try {
    args = parseImportArgs(process.argv.slice(2));
  } catch (e) {
    console.error(`${errorMessage(e)}\n\n${USAGE}`);
    return 2;
  }
  if (args.help) {
    log(USAGE);
    return 0;
  }
  return run(args);
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(`\nFAILED: ${errorMessage(e)}`);
    process.exit(1);
  },
);
