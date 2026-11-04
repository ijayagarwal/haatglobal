/**
 * verify-db: prove the target holds exactly the source's data and schema.
 *
 * Both sides are opened READ-ONLY, each in one repeatable-read snapshot,
 * with identical session settings (lib/sql.ts SESSION_SETTINGS). For every
 * public table: row count + md5 over each row's text (columns sorted by
 * name, rows in primary-key order). Then the schema: columns, constraints,
 * indexes, enums, sequences, plus the Drizzle journal.
 *
 *   --tables a,b              only these tables
 *   --exclude-columns t.c,…   leave columns out of the row text; "rewritten"
 *                             means the five columns rewrite-urls changes
 *   --source-manifest file    compare with copy-db's digests (taken in the
 *                             copy's own snapshot) instead of the live source
 *   --allow-schema-diff       schema errors are reported but do not fail
 *   --self-test               source AND target = the source URL, both
 *                             read-only; the target shares the source's
 *                             exported snapshot, so every table must match
 *
 * Exit 1 on any data mismatch, journal difference or schema error.
 */

import { join } from "node:path";
import { listFlag } from "../lib/args";
import {
  diffSchemas,
  loadMigrationJournal,
  loadSchemaSnapshot,
  type SchemaDifference,
  type SchemaSnapshot,
} from "../lib/catalog";
import { assertSafeTargets, describeDbUrl, requireKeys } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { checkSourceAgainstLocal, compareJournals, readLocalMigrations } from "../lib/journal";
import { type CopyManifest, manifestDigest, readManifest } from "../lib/manifest";
import {
  type Db,
  errorMessage,
  openReadOnly,
  scalar,
  type Tx,
  withReadOnlySnapshot,
} from "../lib/pg";
import { formatTable } from "../lib/report";
import { digestSql, type TableInfo } from "../lib/sql";
import { REWRITTEN_COLUMN_KEYS } from "../lib/url-rewrite";

type Digest = { n: string; md5: string };

async function digest(db: Db, query: string): Promise<Digest> {
  const [row] = (await db.unsafe(query)) as unknown as Digest[];
  return row;
}

/** "rewritten" expands to the five URL columns; anything else is table.column. */
export function expandExclusions(values: readonly string[]): string[] {
  return [...new Set(values.flatMap((v) => (v === "rewritten" ? REWRITTEN_COLUMN_KEYS : [v])))];
}

function exclusionsByTable(keys: readonly string[], tables: ReadonlyMap<string, TableInfo>) {
  const out = new Map<string, Set<string>>();
  for (const key of keys) {
    const dot = key.indexOf(".");
    const table = key.slice(0, dot);
    const column = key.slice(dot + 1);
    const info = tables.get(table);
    if (dot < 1 || !info || !info.columns.some((c) => c.name === column)) {
      throw new Error(`--exclude-columns: ${key} is not a column of a public table on the source.`);
    }
    const set = out.get(table) ?? new Set<string>();
    set.add(column);
    out.set(table, set);
  }
  return out;
}

type Outcome = {
  dataRows: string[][];
  mismatched: string[];
  schemaDiffs: SchemaDifference[];
  journalProblems: string[];
  journalNotes: string[];
  snapshotNote: string;
};

async function compare(
  ctx: Ctx,
  stx: Tx,
  ttx: Tx,
  manifest: CopyManifest | null,
  snapshotNote: string,
): Promise<Outcome> {
  const tablesFilter = new Set(listFlag(ctx.flags.tables));
  const excludeKeys = expandExclusions(listFlag(ctx.flags["exclude-columns"]));

  const [srcSchema, dstSchema]: [SchemaSnapshot, SchemaSnapshot] = await Promise.all([
    loadSchemaSnapshot(stx),
    loadSchemaSnapshot(ttx),
  ]);
  const excluded = exclusionsByTable(excludeKeys, srcSchema.tables);
  for (const t of tablesFilter) {
    if (!srcSchema.tables.has(t))
      throw new Error(`--tables: ${t} is not a public table on the source.`);
  }

  // Data.
  const names = [...srcSchema.tables.keys()]
    .filter((n) => tablesFilter.size === 0 || tablesFilter.has(n))
    .sort();
  const dataRows: string[][] = [];
  const mismatched: string[] = [];
  for (const name of names) {
    const table = srcSchema.tables.get(name) as TableInfo;
    const target = dstSchema.tables.get(name);
    if (!target) {
      dataRows.push([name, "-", "-", "MISSING ON TARGET"]);
      mismatched.push(name);
      continue;
    }
    const ex = excluded.get(name) ?? new Set<string>();
    const plan = digestSql(table, ex);
    let s: Digest;
    if (manifest) {
      const recorded = manifestDigest(manifest, name, ex);
      if (!recorded) {
        throw new Error(
          `The manifest has no digest for ${name} excluding [${[...ex].join(", ")}]. Use the live source, or exclude only "rewritten".`,
        );
      }
      s = { n: String(recorded.rows), md5: recorded.md5 };
    } else {
      s = await digest(stx, plan.sql);
    }
    let d: Digest;
    try {
      d = await digest(ttx, plan.sql);
    } catch (e) {
      dataRows.push([name, s.n, "-", `ERROR ${errorMessage(e)}`]);
      mismatched.push(name);
      continue;
    }
    const same = s.n === d.n && s.md5 === d.md5;
    if (!same) mismatched.push(name);
    const note = ex.size > 0 ? ` (without ${[...ex].sort().join(", ")})` : "";
    dataRows.push([
      name,
      s.n,
      d.n,
      same ? `equal${note}` : `MISMATCH md5 ${s.md5.slice(0, 8)} vs ${d.md5.slice(0, 8)}${note}`,
    ]);
  }

  // Schema.
  let schemaDiffs = diffSchemas(srcSchema, dstSchema);
  if (tablesFilter.size > 0) {
    schemaDiffs = schemaDiffs.filter((d) => {
      const owner = d.object.includes(".") ? d.object.slice(0, d.object.indexOf(".")) : d.object;
      return tablesFilter.has(owner) || !srcSchema.tables.has(owner);
    });
  }
  if (manifest) {
    // Sequences moved on the live source since the copy; compare with the manifest instead.
    schemaDiffs = schemaDiffs.filter((d) => d.kind !== "sequence");
    for (const [seq, state] of Object.entries(manifest.sequences)) {
      const now = dstSchema.sequences.get(seq);
      if (now !== state) {
        schemaDiffs.push({
          severity: "error",
          kind: "sequence",
          object: seq,
          detail: `manifest ${state} | target ${now ?? "missing"}`,
        });
      }
    }
  }

  // Journal.
  const journalProblems: string[] = [];
  const journalNotes: string[] = [];
  const [sj, tj] = await Promise.all([loadMigrationJournal(stx), loadMigrationJournal(ttx)]);
  if (!sj || !tj) {
    journalProblems.push(`drizzle.__drizzle_migrations missing on ${!sj ? "source" : "target"}`);
  } else {
    const local = readLocalMigrations(join(ctx.repoRoot, "drizzle"));
    const cmp = compareJournals(sj, tj, local);
    for (const m of cmp.missingOnTarget)
      journalProblems.push(`missing on target: created_at ${m.createdAt}`);
    for (const x of cmp.extraOnTarget) {
      const text = `extra on target: ${x.tag ?? x.createdAt}`;
      if (x.pending) journalNotes.push(`${text} (pending on the source)`);
      else journalProblems.push(text);
    }
    if (cmp.identical) journalNotes.push(`identical (${sj.length} rows)`);
    // This checkout against what production ran: the schema step refuses to
    // migrate on a mismatch, so surface it here first.
    const localCheck = checkSourceAgainstLocal(sj, local);
    journalNotes.push(
      localCheck.ok
        ? `local drizzle/ files: all ${sj.length} source migrations present with identical hashes (${local.length} files)`
        : `local drizzle/ files DIFFER from the source journal:\n  ${localCheck.problems.join("\n  ")}`,
    );
  }

  return { dataRows, mismatched, schemaDiffs, journalProblems, journalNotes, snapshotNote };
}

export async function verifyDbCommand(ctx: Ctx): Promise<number> {
  const { env, flags } = ctx;
  const selfTest = flags["self-test"] === true;
  let sourceUrl: string;
  let targetUrl: string;
  if (selfTest) {
    const url = env.SOURCE_DATABASE_URL ?? env.DIRECT_URL;
    if (!url)
      throw new Error("--self-test needs SOURCE_DATABASE_URL (or DIRECT_URL) in the env file.");
    sourceUrl = url;
    targetUrl = url;
  } else {
    requireKeys(env, ["SOURCE_DATABASE_URL", "TARGET_DATABASE_URL"], "verify-db");
    sourceUrl = env.SOURCE_DATABASE_URL;
    targetUrl = env.TARGET_DATABASE_URL;
  }
  // Both sides are read-only below; --self-test is the one case where they may be the same server.
  assertSafeTargets({ source: sourceUrl, targets: [targetUrl], selfTest });
  const manifestPath =
    typeof flags["source-manifest"] === "string" ? flags["source-manifest"] : null;
  const manifest = manifestPath ? readManifest(manifestPath) : null;

  heading(
    `verify-db ${manifest ? `manifest ${manifestPath} (snapshot ${manifest.takenAt})` : describeDbUrl(sourceUrl)} vs ${describeDbUrl(targetUrl)}${selfTest ? " [SELF-TEST, both read-only]" : ""}`,
  );
  const src = openReadOnly(sourceUrl, "haat-verify-source", ctx.verbose);
  const dst = openReadOnly(targetUrl, "haat-verify-target", ctx.verbose);
  const started = Date.now();
  let outcome: Outcome;
  try {
    outcome = await withReadOnlySnapshot(src, async (stx) => {
      const sourceVersion = await scalar(stx, "SHOW server_version");
      log(`source server ${sourceVersion}`);
      let snapshotId: string | undefined;
      // --independent: separate snapshots even in the self-test, to show two
      // unrelated sessions agree (production may move in between).
      if (selfTest && flags.independent !== true) {
        snapshotId = (await scalar(stx, "SELECT pg_export_snapshot()")) ?? undefined;
      }
      const run = (importSnapshot?: string) =>
        withReadOnlySnapshot(
          dst,
          async (ttx) => {
            log(`target server ${await scalar(ttx, "SHOW server_version")}`);
            return compare(
              ctx,
              stx,
              ttx,
              manifest,
              importSnapshot ? "target shares the source's snapshot" : "independent snapshots",
            );
          },
          { importSnapshot },
        );
      if (!snapshotId) return run();
      try {
        return await run(snapshotId);
      } catch (e) {
        log(`(could not share the snapshot: ${errorMessage(e)}; comparing independent snapshots)`);
        return run();
      }
    });
  } finally {
    await src.end({ timeout: 5 });
    await dst.end({ timeout: 5 });
  }

  heading("Data");
  log(formatTable(["Table", "Source rows", "Target rows", "Result"], outcome.dataRows));
  const equal = outcome.dataRows.length - outcome.mismatched.length;
  log(`\n${equal}/${outcome.dataRows.length} tables equal (${outcome.snapshotNote}).`);
  if (outcome.mismatched.length > 0) log(`MISMATCHED: ${outcome.mismatched.join(", ")}`);

  heading("Schema");
  const errors = outcome.schemaDiffs.filter((d) => d.severity === "error");
  if (outcome.schemaDiffs.length === 0) log("No differences.");
  else {
    log(
      formatTable(
        ["Severity", "Kind", "Object", "Detail"],
        outcome.schemaDiffs.map((d) => [d.severity, d.kind, d.object, d.detail]),
      ),
    );
  }
  log(
    `\n${errors.length} error(s), ${outcome.schemaDiffs.filter((d) => d.severity === "warn").length} warning(s), ${outcome.schemaDiffs.filter((d) => d.severity === "info").length} note(s).`,
  );

  heading("Drizzle journal");
  for (const n of outcome.journalNotes) log(n);
  for (const p of outcome.journalProblems) log(`PROBLEM: ${p}`);

  const schemaFails = errors.length > 0 && flags["allow-schema-diff"] !== true;
  const ok =
    outcome.mismatched.length === 0 && outcome.journalProblems.length === 0 && !schemaFails;
  log(
    `\n${ok ? "GO" : "NO-GO"}: verify-db finished in ${((Date.now() - started) / 1000).toFixed(1)} s.`,
  );
  return ok ? 0 : 1;
}
