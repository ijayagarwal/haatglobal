/**
 * write-check (SOURCE, read-only): prove Supabase stopped taking writes
 * once maintenance mode is on.
 *
 *   write-check --save before.json      record a fingerprint
 *   write-check --compare before.json   take another and list what moved
 *
 * The fingerprint, per public table: row count, max(updated_at) where the
 * column exists, and the cumulative insert/update/delete counters from
 * pg_stat_user_tables. Plus auth.users and storage.objects (count +
 * max(updated_at)), which the cutover also copies.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { stringFlag } from "../lib/args";
import { requireKeys } from "../lib/config";
import { type Ctx, heading, log } from "../lib/context";
import { openReadOnly, scalar, withReadOnlySnapshot } from "../lib/pg";
import { formatTable } from "../lib/report";
import { qualified } from "../lib/sql";

export type Fingerprint = { takenAt: string; entries: Record<string, string> };

/** Keys whose values differ between two fingerprints (added/removed keys included). */
export function diffFingerprints(a: Fingerprint, b: Fingerprint): Array<[string, string, string]> {
  const keys = [...new Set([...Object.keys(a.entries), ...Object.keys(b.entries)])].sort();
  return keys
    .filter((k) => a.entries[k] !== b.entries[k])
    .map((k) => [k, a.entries[k] ?? "(absent)", b.entries[k] ?? "(absent)"]);
}

async function takeFingerprint(ctx: Ctx): Promise<Fingerprint> {
  const src = openReadOnly(ctx.env.SOURCE_DATABASE_URL, "haat-write-check", ctx.verbose);
  try {
    return await withReadOnlySnapshot(src, async (tx) => {
      const takenAt = (await scalar(tx, "SELECT now()::text")) ?? "";
      const entries: Record<string, string> = {};
      const tables = (await tx.unsafe(`
        SELECT c.relname AS name,
               EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid
                       AND a.attname = 'updated_at' AND NOT a.attisdropped) AS has_updated
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
        ORDER BY 1`)) as unknown as Array<{ name: string; has_updated: boolean }>;
      for (const t of tables) {
        const [row] = (await tx.unsafe(
          `SELECT count(*)::text AS n${t.has_updated ? ", max(updated_at)::text AS u" : ""} FROM ${qualified(t.name)}`,
        )) as unknown as Array<{ n: string; u?: string | null }>;
        entries[`public.${t.name}`] = t.has_updated
          ? `${row.n} rows, max(updated_at) ${row.u ?? "-"}`
          : `${row.n} rows`;
      }
      const stats = (await tx.unsafe(`
        SELECT relname AS name, (n_tup_ins + n_tup_upd + n_tup_del)::text AS writes
        FROM pg_stat_user_tables WHERE schemaname = 'public'`)) as unknown as Array<{
        name: string;
        writes: string;
      }>;
      for (const s of stats) entries[`writes.${s.name}`] = s.writes;
      for (const t of ["auth.users", "storage.objects"]) {
        const [schema, table] = t.split(".");
        const [row] = (await tx.unsafe(
          `SELECT count(*)::text AS n, max(updated_at)::text AS u FROM ${qualified(table, schema)}`,
        )) as unknown as Array<{ n: string; u: string | null }>;
        entries[t] = `${row.n} rows, max(updated_at) ${row.u ?? "-"}`;
      }
      return { takenAt, entries };
    });
  } finally {
    await src.end({ timeout: 5 });
  }
}

export async function writeCheckCommand(ctx: Ctx): Promise<number> {
  requireKeys(ctx.env, ["SOURCE_DATABASE_URL"], "write-check");
  const save = stringFlag(ctx.flags.save);
  const against = stringFlag(ctx.flags.compare);
  if (!save && !against) throw new Error("write-check needs --save <file> or --compare <file>.");

  heading("write-check (source, read-only)");
  const now = await takeFingerprint(ctx);
  log(`fingerprint at ${now.takenAt}: ${Object.keys(now.entries).length} entries`);
  if (save) {
    writeFileSync(save, `${JSON.stringify(now, null, 2)}\n`);
    log(`saved to ${save}`);
  }
  if (!against) return 0;

  const before = JSON.parse(readFileSync(against, "utf8")) as Fingerprint;
  const diffs = diffFingerprints(before, now);
  log(`compared with ${against} (taken ${before.takenAt})`);
  if (diffs.length === 0) {
    log("GO: nothing changed. The source is quiet.");
    return 0;
  }
  log(formatTable(["What", "Before", "Now"], diffs));
  log(`\nNO-GO: ${diffs.length} change(s). Something still writes to Supabase.`);
  return 1;
}
