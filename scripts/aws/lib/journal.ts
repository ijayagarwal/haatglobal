/**
 * Drizzle migration journal checks (drizzle.__drizzle_migrations).
 *
 * A row is (hash, created_at): sha256 of the migration file's text and the
 * journal's `when` timestamp. Two databases built from the same migration
 * files carry identical rows, so comparing the sets proves the target's
 * schema came from exactly the files production ran.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readMigrationFiles } from "drizzle-orm/migrator";
import type { MigrationRow } from "./catalog";

export type LocalMigration = { tag: string; hash: string; createdAt: string };

export function readLocalMigrations(migrationsFolder: string): LocalMigration[] {
  const journal = JSON.parse(
    readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"),
  ) as {
    entries: Array<{ tag: string; when: number }>;
  };
  const files = readMigrationFiles({ migrationsFolder });
  return files.map((f, i) => ({
    tag: journal.entries[i]?.tag ?? `#${i}`,
    hash: f.hash,
    createdAt: String(f.folderMillis),
  }));
}

const keyOf = (r: MigrationRow) => `${r.createdAt}:${r.hash}`;

/**
 * Before touching the target: every migration production has applied must
 * exist locally with the same hash. A mismatch means this checkout is not
 * the code production runs (wrong branch, or a migration edited after it
 * was applied).
 */
export function checkSourceAgainstLocal(
  source: readonly MigrationRow[],
  local: readonly LocalMigration[],
): { ok: boolean; problems: string[] } {
  const localByKey = new Map(local.map((l) => [`${l.createdAt}:${l.hash}`, l]));
  const localByTime = new Map(local.map((l) => [l.createdAt, l]));
  const problems: string[] = [];
  for (const row of source) {
    if (localByKey.has(keyOf(row))) continue;
    const sameTime = localByTime.get(row.createdAt);
    problems.push(
      sameTime
        ? `${sameTime.tag}: applied on the source with hash ${row.hash.slice(0, 12)}…, local file hashes to ${sameTime.hash.slice(0, 12)}… (file edited after it was applied, or line endings differ)`
        : `source row created_at=${row.createdAt} hash=${row.hash.slice(0, 12)}… has no local migration file`,
    );
  }
  return { ok: problems.length === 0, problems };
}

export type JournalComparison = {
  identical: boolean;
  /** Target lacks a row the source has: always an error. */
  missingOnTarget: MigrationRow[];
  /** Target has rows the source lacks. `pending` = a local migration newer than the source's last. */
  extraOnTarget: Array<MigrationRow & { tag: string | null; pending: boolean }>;
};

export function compareJournals(
  source: readonly MigrationRow[],
  target: readonly MigrationRow[],
  local: readonly LocalMigration[],
): JournalComparison {
  const s = new Set(source.map(keyOf));
  const t = new Set(target.map(keyOf));
  // Milliseconds since 1970: well inside Number's exact range.
  const lastSource = source.reduce((m, r) => Math.max(m, Number(r.createdAt)), 0);
  const localByKey = new Map(local.map((l) => [`${l.createdAt}:${l.hash}`, l]));
  const missingOnTarget = source.filter((r) => !t.has(keyOf(r)));
  const extraOnTarget = target
    .filter((r) => !s.has(keyOf(r)))
    .map((r) => {
      const l = localByKey.get(keyOf(r));
      return { ...r, tag: l?.tag ?? null, pending: !!l && Number(r.createdAt) > lastSource };
    });
  return {
    identical: missingOnTarget.length === 0 && extraOnTarget.length === 0,
    missingOnTarget,
    extraOnTarget,
  };
}
