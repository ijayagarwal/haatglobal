/**
 * copy-db: copy every row of every public table from Supabase to RDS.
 *
 * Source: ONE repeatable-read, read-only transaction, so every table comes
 * from the same instant. It exports its snapshot; each table's COPY OUT runs
 * on a throwaway read-only connection that imports it (lib/pg.ts readCopyOut
 * says why no statement may follow a COPY OUT on its connection). Digests,
 * catalogs and sequences are read on the controlling connection, which never
 * runs COPY. Target: the master connection with
 * session_replication_role = replica (FK triggers off, so load order does
 * not matter), then SET ROLE to the app role so the tables' owner does the
 * writing (RLS-enabled tables accept COPY only from their owner). All of it
 * is ONE target transaction:
 *
 *   TRUNCATE all copied tables → COPY each table (explicit column list,
 *   generated columns left out) → md5 of every table on both sides →
 *   every foreign key checked for orphan rows (replica mode skipped the FK
 *   triggers) → sequences set to the source's last_value / is_called →
 *   COMMIT.
 *
 * Any mismatch rolls the whole copy back, so the target is either an exact
 * copy or unchanged. Every step has a deadline; on expiry both connections
 * are closed, so the server rolls the target back and the command exits
 * instead of hanging with the TRUNCATE locks held. Re-runnable (the
 * rehearsal, then the cutover).
 *
 * Tables that exist only on the target (pending migrations, e.g. 0065's
 * auth_* tables, which import-auth fills) are left alone, unless
 * --reset-target-only empties them in the same TRUNCATE (the cutover run:
 * it clears accounts and sessions created while testing the rehearsal copy,
 * before import-auth runs again).
 */

import { loadForeignKeyColumns, loadForeignKeys, loadSequences, loadTables } from "../lib/catalog";
import { assertSafeTargets, describeDbUrl, parseDbUrl, requireKeys } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { type CopyManifest, type ManifestTable, variantKey, writeManifest } from "../lib/manifest";
import {
  applySessionSettings,
  copyTable,
  type Db,
  errorMessage,
  openReadOnly,
  openTarget,
  scalar,
  type Tx,
  withDeadline,
  withReadOnlySnapshot,
} from "../lib/pg";
import { formatDuration, formatTable } from "../lib/report";
import {
  copyColumns,
  copyInSql,
  copyOutSql,
  digestSql,
  type ForeignKey,
  orphanCountSql,
  qualified,
  quoteIdent,
  type TableInfo,
  topoOrder,
  truncateSql,
} from "../lib/sql";
import { REWRITTEN_COLUMN_KEYS } from "../lib/url-rewrite";

type Digest = { n: string; md5: string };

/** Reading one table from the source. haat's largest table takes seconds. */
const READ_DEADLINE_MS = 10 * 60 * 1000;
/** One table: COPY out, COPY in and both digests. */
const TABLE_DEADLINE_MS = 15 * 60 * 1000;
/** The orphan check and the sequences, after the load. */
const FINISH_DEADLINE_MS = 10 * 60 * 1000;

async function digest(db: Db, query: string): Promise<Digest> {
  const [row] = (await db.unsafe(query)) as unknown as Digest[];
  return row;
}

/** Columns of `table` that rewrite-urls changes (for the manifest's extra digest). */
function rewrittenColumnsOf(table: TableInfo): string[] {
  return REWRITTEN_COLUMN_KEYS.filter((k) => k.startsWith(`${table.name}.`))
    .map((k) => k.slice(table.name.length + 1))
    .filter((c) => table.columns.some((col) => col.name === c));
}

/** Refuse a load the target's shape cannot take. */
function checkShape(src: TableInfo, dst: TableInfo | undefined): string[] {
  if (!dst) return [`${src.name}: missing on target (run the schema step)`];
  const problems: string[] = [];
  const dstCols = new Map(dst.columns.map((c) => [c.name, c]));
  for (const c of copyColumns(src)) {
    const d = dstCols.get(c);
    if (!d) problems.push(`${src.name}.${c}: missing on target`);
    else if (d.generated !== "") problems.push(`${src.name}.${c}: generated on target only`);
  }
  for (const d of dst.columns) {
    const inSource = src.columns.some((c) => c.name === d.name);
    if (!inSource && d.notNull && d.default === null && d.generated === "" && d.identity === "") {
      problems.push(`${src.name}.${d.name}: NOT NULL without default, only on target`);
    }
  }
  return problems;
}

export async function copyDbCommand(ctx: Ctx): Promise<number> {
  const { env, flags } = ctx;
  requireKeys(
    env,
    ["SOURCE_DATABASE_URL", "TARGET_ADMIN_DATABASE_URL", "TARGET_DATABASE_URL"],
    "copy-db",
  );
  assertSafeTargets({
    source: env.SOURCE_DATABASE_URL,
    targets: [env.TARGET_ADMIN_DATABASE_URL, env.TARGET_DATABASE_URL],
  });
  const appRole = parseDbUrl(env.TARGET_DATABASE_URL).user;
  const verify = flags["no-verify"] !== true;
  const manifestPath = typeof flags.manifest === "string" ? flags.manifest : undefined;

  heading(
    `copy-db ${describeDbUrl(env.SOURCE_DATABASE_URL)} (read-only) -> ${describeDbUrl(env.TARGET_ADMIN_DATABASE_URL)}`,
  );
  const src = openReadOnly(env.SOURCE_DATABASE_URL, "haat-migrate-copy", ctx.verbose);
  const dst = openTarget(env.TARGET_ADMIN_DATABASE_URL, "haat-migrate-copy", ctx.verbose);
  const started = Date.now();
  // Assigned inside the transaction callback; the cast stops TypeScript
  // narrowing it to null for the code after the transaction.
  let manifest = null as CopyManifest | null;
  let mode = "";
  // On a missed deadline: close both connections. The server then rolls the
  // target transaction back (TRUNCATE included) and every pending query fails,
  // so the command exits NO-GO instead of waiting forever.
  let deadlineMissed = null as Error | null;
  const abort = (reason: Error) => {
    deadlineMissed = reason;
    log(`${reason.message}: closing both connections; the target transaction rolls back.`);
    void src.end({ timeout: 0 }).catch(() => {});
    void dst.end({ timeout: 0 }).catch(() => {});
  };

  try {
    let replica = true;
    try {
      await dst.unsafe("SET session_replication_role = replica");
      mode = "session_replication_role = replica (FK triggers off during the load)";
    } catch (e) {
      replica = false;
      mode = `FALLBACK: session_replication_role refused (${errorMessage(e)}); loading in FK order, cycle constraints dropped and re-added`;
    }
    log(`mode: ${mode}`);
    await dst.unsafe(`SET ROLE ${quoteIdent(appRole)}`);

    const rows: string[][] = [];
    const mismatches: string[] = [];

    await withReadOnlySnapshot(src, async (stx: Tx) => {
      const takenAt = (await scalar(stx, "SELECT now()::text")) ?? "";
      log(`source snapshot at ${takenAt}`);
      const snapshotId = await scalar(stx, "SELECT pg_export_snapshot()");
      if (!snapshotId) throw new Error("pg_export_snapshot() returned nothing.");
      const source = {
        url: env.SOURCE_DATABASE_URL,
        snapshotId,
        appName: "haat-migrate-copy-out",
        verbose: ctx.verbose,
      };
      const srcTables = await loadTables(stx);

      await dst.begin(async (ttx: Tx) => {
        await applySessionSettings(ttx, true);
        const dstTables = await loadTables(ttx);
        const names = [...srcTables.keys()].sort();

        const problems = names.flatMap((n) =>
          checkShape(srcTables.get(n) as TableInfo, dstTables.get(n)),
        );
        if (problems.length > 0) {
          throw new Error(`The target's schema cannot take this copy:\n  ${problems.join("\n  ")}`);
        }
        const targetOnly = [...dstTables.keys()].filter((n) => !srcTables.has(n)).sort();
        const resetTargetOnly = flags["reset-target-only"] === true;
        if (targetOnly.length > 0) {
          log(
            resetTargetOnly
              ? `emptied too (target only, --reset-target-only): ${targetOnly.join(", ")}`
              : `left alone (target only): ${targetOnly.join(", ")}`,
          );
        }

        const emptied = resetTargetOnly ? [...names, ...targetOnly] : names;
        const existing = await scalar(
          ttx,
          `SELECT (${emptied.map((n) => `(SELECT count(*) FROM ${qualified(n)})`).join(" + ")})::text`,
        );
        if (Number(existing) > 0 && flags.yes !== true) {
          throw new Error(
            `The target already holds ${existing} rows in these tables. Re-run with --yes to replace them (the rehearsal re-run, or the cutover after a rehearsal).`,
          );
        }

        let order = names;
        let dropped: ForeignKey[] = [];
        if (!replica) {
          const fks = await loadForeignKeys(ttx);
          const topo = topoOrder(names, fks);
          order = topo.order;
          dropped = topo.cycleConstraints;
          for (const fk of dropped) {
            await ttx.unsafe(
              `ALTER TABLE ${qualified(fk.from)} DROP CONSTRAINT ${quoteIdent(fk.name)}`,
            );
          }
          await ttx.unsafe("SET CONSTRAINTS ALL DEFERRED");
          if (dropped.length > 0) {
            log(`dropped for the load, re-added after: ${dropped.map((f) => f.name).join(", ")}`);
          }
        }

        await ttx.unsafe(truncateSql(emptied));
        log(`truncated ${emptied.length} tables on the target`);

        const tables: Record<string, ManifestTable> = {};
        let index = 0;
        for (const name of order) {
          index += 1;
          const table = srcTables.get(name) as TableInfo;
          const cols = copyColumns(table);
          const t0 = Date.now();
          const step = async () => {
            let bytes: number;
            try {
              bytes = await copyTable(
                source,
                ttx,
                copyOutSql(name, cols),
                copyInSql(name, cols),
                READ_DEADLINE_MS,
              );
            } catch (e) {
              throw new Error(`COPY ${name} failed: ${errorMessage(e)}`);
            }
            const plan = digestSql(table);
            const s = await digest(stx, plan.sql);
            let status = "copied";
            if (verify) {
              const d = await digest(ttx, plan.sql);
              const same = s.n === d.n && s.md5 === d.md5;
              status = same ? "equal" : `MISMATCH (target ${d.n} rows, md5 ${d.md5.slice(0, 8)})`;
              if (!same) mismatches.push(name);
            }
            const variants: Record<string, string> = {};
            const rewritten = rewrittenColumnsOf(table);
            if (rewritten.length > 0) {
              const v = await digest(stx, digestSql(table, new Set(rewritten)).sql);
              variants[variantKey(rewritten)] = v.md5;
            }
            tables[name] = {
              rows: Number(s.n),
              md5: s.md5,
              columns: plan.columns,
              orderBy: plan.orderBy,
              variants,
            };
            const line = [name, s.n, s.md5.slice(0, 12), status, formatDuration(Date.now() - t0)];
            rows.push(line);
            // Always one line per table, so a stall shows which table it is.
            log(
              `  [${index}/${order.length}] ${name}: ${s.n} rows, ${bytes} bytes, ${status}, ${formatDuration(Date.now() - t0)}`,
            );
          };
          await withDeadline(step(), TABLE_DEADLINE_MS, `copy of ${name}`, abort);
        }

        const finish = async () => {
          for (const fk of dropped) {
            await ttx.unsafe(
              `ALTER TABLE ${qualified(fk.from)} ADD CONSTRAINT ${quoteIdent(fk.name)} ${fk.def}`,
            );
          }

          // Foreign keys: with session_replication_role = replica nothing
          // checked them during the load, and the md5s only prove the target
          // equals the source. A key the migrations create but production
          // lacks would otherwise be committed broken yet marked valid.
          const loaded = new Set(names);
          const fks = (await loadForeignKeyColumns(ttx)).filter((fk) => loaded.has(fk.from));
          for (const fk of fks) {
            const n = await scalar(ttx, orphanCountSql(fk));
            if (Number(n) > 0) mismatches.push(`foreign key ${fk.name}: ${n} orphan row(s)`);
          }
          log(`foreign keys checked: ${fks.length}`);

          // Sequences: exact last_value + is_called.
          const srcSeqs = await loadSequences(stx);
          const dstSeqNames = new Set((await loadSequences(ttx)).map((s) => s.name));
          for (const seq of srcSeqs) {
            if (!dstSeqNames.has(seq.name)) {
              mismatches.push(`sequence ${seq.name} missing on target`);
              continue;
            }
            await ttx.unsafe("SELECT setval($1::regclass, $2::bigint, $3::boolean)", [
              qualified(seq.name),
              seq.lastValue,
              seq.isCalled,
            ]);
          }
          const after = new Map((await loadSequences(ttx)).map((s) => [s.name, s]));
          for (const seq of srcSeqs) {
            const d = after.get(seq.name);
            if (d && (d.lastValue !== seq.lastValue || d.isCalled !== seq.isCalled)) {
              mismatches.push(`sequence ${seq.name}`);
            }
          }
          log(`sequences set: ${srcSeqs.length}`);
          return srcSeqs;
        };
        const srcSeqs = await withDeadline(
          finish(),
          FINISH_DEADLINE_MS,
          "foreign-key check and sequences",
          abort,
        );

        heading("Rows per table");
        log(formatTable(["Table", "Rows", "md5", "Status", "Time"], rows));
        const total = Object.values(tables).reduce((n, t) => n + t.rows, 0);
        log(`\n${names.length} tables, ${total} rows`);

        if (mismatches.length > 0) {
          throw new Error(
            `Mismatch after copy, rolled back (target unchanged): ${mismatches.join(", ")}`,
          );
        }
        manifest = {
          version: 1,
          takenAt,
          source: describeDbUrl(env.SOURCE_DATABASE_URL),
          target: describeDbUrl(env.TARGET_DATABASE_URL),
          tables,
          sequences: Object.fromEntries(
            srcSeqs.map((s) => [s.name, `${s.lastValue}/${s.isCalled}`]),
          ),
        };
      });
    });

    // Fresh planner statistics for the newly loaded tables (owner's tables only).
    await dst.unsafe("ANALYZE");
    log(`committed; ANALYZE done. Total ${formatDuration(Date.now() - started)}.`);
    log(
      verify
        ? "GO: every table's row count and md5 match the source snapshot."
        : "Copied (not verified: --no-verify).",
    );
    if (manifest && manifestPath) {
      writeManifest(manifestPath, manifest);
      log(`manifest written to ${manifestPath}`);
    }
    return 0;
  } catch (e) {
    // After an abort the closed connections' errors arrive first; report why.
    if (deadlineMissed) {
      throw new Error(
        `${deadlineMissed.message}. Both connections were closed; the server rolls the target transaction back, so the target is unchanged. Then: ${errorMessage(e)}`,
      );
    }
    throw e;
  } finally {
    try {
      await dst.unsafe("RESET ROLE");
      await dst.unsafe("RESET session_replication_role");
    } catch {
      // The connection may already be gone; ending it resets everything.
    }
    await src.end({ timeout: 5 });
    await dst.end({ timeout: 5 });
  }
}
