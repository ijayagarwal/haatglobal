/**
 * scan-migrations and schema.
 *
 * scan-migrations (no database): list every Supabase-only statement in the
 * journal's migrations, with file:line and how RDS handles it.
 *
 * schema: scan first and stop on anything that would fail; check that every
 * migration production has applied exists locally with the same hash; apply
 * all migrations to the target as haat_app with drizzle-orm's programmatic
 * migrator (NOT drizzle-kit — drizzle.config.ts loads .env.local, which is
 * production); then compare the target's journal with the source's.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { loadMigrationJournal, type MigrationRow } from "../lib/catalog";
import { assertSafeTargets, describeDbUrl, requireKeys } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import {
  checkSourceAgainstLocal,
  compareJournals,
  type LocalMigration,
  readLocalMigrations,
} from "../lib/journal";
import { type ScanFinding, scanEnumValueUse, scanMigrationSql } from "../lib/migration-scan";
import { openReadOnly, openTarget, scalar, withReadOnlySnapshot } from "../lib/pg";
import { clip, formatTable } from "../lib/report";

export function migrationsFolder(repoRoot: string): string {
  return join(repoRoot, "drizzle");
}

/** The migrations the journal lists, in order, with their text. */
export function journalFiles(repoRoot: string): Array<{ file: string; text: string }> {
  const folder = migrationsFolder(repoRoot);
  const journal = JSON.parse(readFileSync(join(folder, "meta", "_journal.json"), "utf8")) as {
    entries: Array<{ tag: string }>;
  };
  return journal.entries.map((e) => {
    const file = `drizzle/${e.tag}.sql`;
    return { file, text: readFileSync(join(folder, `${e.tag}.sql`), "utf8") };
  });
}

export function scanAll(repoRoot: string): ScanFinding[] {
  const files = journalFiles(repoRoot);
  return [
    ...files.flatMap(({ file, text }) => scanMigrationSql(file, text)),
    ...scanEnumValueUse(files),
  ];
}

function printFindings(findings: readonly ScanFinding[], fileCount: number): void {
  if (findings.length === 0) {
    log(`No Supabase-only statements in ${fileCount} migrations.`);
    return;
  }
  log(
    formatTable(
      ["Where", "Status", "Statement", "Handling"],
      findings.map((f) => [`${f.file}:${f.line}`, f.status, clip(f.text, 70), f.handling]),
    ),
  );
  const by = (s: string) => findings.filter((f) => f.status === s).length;
  log(
    `\n${fileCount} migrations scanned: ${by("ok")} handled, ${by("review")} to review, ${by("fails")} would fail.`,
  );
}

export async function scanMigrationsCommand(ctx: Ctx): Promise<number> {
  heading("Supabase-only statements in drizzle/*.sql");
  const findings = scanAll(ctx.repoRoot);
  printFindings(findings, journalFiles(ctx.repoRoot).length);
  return findings.some((f) => f.status === "fails") ? 1 : 0;
}

function tagFor(local: readonly LocalMigration[], row: MigrationRow): string {
  return (
    local.find((l) => l.hash === row.hash && l.createdAt === row.createdAt)?.tag ?? "(unknown)"
  );
}

export async function schemaCommand(ctx: Ctx): Promise<number> {
  const { env } = ctx;
  requireKeys(env, ["TARGET_DATABASE_URL"], "schema");
  assertSafeTargets({ source: env.SOURCE_DATABASE_URL, targets: [env.TARGET_DATABASE_URL] });

  // 1. Scan.
  heading("1/4 Scan migrations for Supabase-only statements");
  const findings = scanAll(ctx.repoRoot);
  printFindings(findings, journalFiles(ctx.repoRoot).length);
  if (findings.some((f) => f.status === "fails") && ctx.flags.force !== true) {
    log("\nNO-GO: statements above would fail on RDS. Nothing was applied.");
    return 1;
  }

  // 2. Production's journal against the local files.
  const folder = migrationsFolder(ctx.repoRoot);
  const local = readLocalMigrations(folder);
  let sourceJournal: MigrationRow[] | null = null;
  heading("2/4 Local migration files vs the source's journal");
  if (env.SOURCE_DATABASE_URL) {
    const src = openReadOnly(env.SOURCE_DATABASE_URL, "haat-migrate-schema", ctx.verbose);
    try {
      sourceJournal = await withReadOnlySnapshot(src, (tx) => loadMigrationJournal(tx));
    } finally {
      await src.end({ timeout: 5 });
    }
    if (!sourceJournal) {
      log("The source has no drizzle.__drizzle_migrations table.");
      return 1;
    }
    const check = checkSourceAgainstLocal(sourceJournal, local);
    log(`source: ${sourceJournal.length} applied; local: ${local.length} files`);
    if (!check.ok) {
      for (const p of check.problems) log(`  ${p}`);
      log(
        "\nNO-GO: this checkout's migrations are not the ones production ran. Nothing was applied.",
      );
      return 1;
    }
    log("Every migration the source has applied exists locally with the same hash.");
  } else {
    log("SOURCE_DATABASE_URL not set: skipping the comparison with production.");
  }

  // 3. Apply.
  heading(`3/4 Apply migrations to ${describeDbUrl(env.TARGET_DATABASE_URL)}`);
  const dst = openTarget(env.TARGET_DATABASE_URL, "haat-migrate-schema", ctx.verbose);
  let targetJournal: MigrationRow[] | null;
  try {
    log(`connected as ${await scalar(dst, "SELECT current_user")}`);
    const before = (await loadMigrationJournal(dst))?.length ?? 0;
    const started = Date.now();
    await migrate(drizzle(dst), { migrationsFolder: folder });
    targetJournal = await loadMigrationJournal(dst);
    const after = targetJournal?.length ?? 0;
    log(
      `applied ${after - before} migration(s) in ${((Date.now() - started) / 1000).toFixed(1)} s; journal now ${after} rows`,
    );
  } finally {
    await dst.end({ timeout: 5 });
  }

  // 4. Compare journals.
  heading("4/4 Target journal vs source journal");
  if (!sourceJournal || !targetJournal) {
    log("Skipped (no source journal).");
    return 0;
  }
  const cmp = compareJournals(sourceJournal, targetJournal, local);
  log(`source ${sourceJournal.length} rows, target ${targetJournal.length} rows`);
  for (const m of cmp.missingOnTarget)
    log(`  MISSING on target: ${tagFor(local, m)} (${m.createdAt})`);
  for (const x of cmp.extraOnTarget) {
    log(
      `  extra on target: ${x.tag ?? "(unknown)"} (${x.createdAt})${x.pending ? " - pending: not yet applied to the source" : ""}`,
    );
  }
  const unexpected = cmp.extraOnTarget.filter((x) => !x.pending);
  if (cmp.missingOnTarget.length > 0 || unexpected.length > 0) {
    log("\nNO-GO: the journals differ beyond pending migrations.");
    return 1;
  }
  log(
    cmp.identical
      ? "\nGO: identical sets of (hash, created_at)."
      : `\nGO: identical for every source row; ${cmp.extraOnTarget.length} newer local migration(s) applied on the target only.`,
  );
  return 0;
}
