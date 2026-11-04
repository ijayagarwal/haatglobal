/**
 * copy-db's manifest: the source digests taken inside the SAME snapshot the
 * copy read. During the rehearsal production keeps taking writes, so a later
 * verify against the live source would flag every busy table; verify-db
 * --source-manifest compares the target with these digests instead.
 *
 * Besides the full digest, each table that holds a rewritten URL column also
 * records a digest with those columns left out (`variants`, keyed by the
 * sorted, comma-joined excluded column names), for the after-rewrite verify.
 */

import { readFileSync, writeFileSync } from "node:fs";

export type ManifestTable = {
  rows: number;
  md5: string;
  columns: string[];
  orderBy: string[];
  variants: Record<string, string>;
};

export type CopyManifest = {
  version: 1;
  takenAt: string;
  source: string;
  target: string;
  tables: Record<string, ManifestTable>;
  sequences: Record<string, string>;
};

export function variantKey(excluded: Iterable<string>): string {
  return [...excluded].sort().join(",");
}

export function writeManifest(path: string, manifest: CopyManifest): void {
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

export function readManifest(path: string): CopyManifest {
  const m = JSON.parse(readFileSync(path, "utf8")) as CopyManifest;
  if (m.version !== 1 || !m.tables) throw new Error(`${path} is not a copy-db manifest.`);
  return m;
}

/** The recorded digest for `table` with `excluded` columns left out, or null. */
export function manifestDigest(
  m: CopyManifest,
  table: string,
  excluded: ReadonlySet<string>,
): { rows: number; md5: string } | null {
  const t = m.tables[table];
  if (!t) return null;
  if (excluded.size === 0) return { rows: t.rows, md5: t.md5 };
  const md5 = t.variants[variantKey(excluded)];
  return md5 ? { rows: t.rows, md5 } : null;
}
