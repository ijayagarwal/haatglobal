/**
 * Catalog reads for the migration tools (public schema only), and the pure
 * schema comparison verify-db prints.
 *
 * Everything is read with plain SELECTs from pg_catalog, so it works on a
 * read-only connection. Callers apply SESSION_SETTINGS first: pg_get_expr and
 * format_type print names relative to search_path.
 */

import type { Db } from "./pg";
import type { ColumnInfo, ForeignKey, ForeignKeyColumns, TableInfo } from "./sql";
import { qualified } from "./sql";

type ColumnRow = {
  table: string;
  name: string;
  type: string;
  not_null: boolean;
  default: string | null;
  identity: string;
  generated: string;
  collatable: boolean;
};

const COLUMNS_SQL = `
  SELECT c.relname AS table, a.attname AS name,
         format_type(a.atttypid, a.atttypmod) AS type,
         a.attnotnull AS not_null,
         pg_get_expr(d.adbin, d.adrelid) AS default,
         a.attidentity::text AS identity,
         a.attgenerated::text AS generated,
         (a.attcollation <> 0) AS collatable
  FROM pg_attribute a
  JOIN pg_class c ON c.oid = a.attrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
    AND a.attnum > 0 AND NOT a.attisdropped
  ORDER BY c.relname, a.attnum`;

const PK_SQL = `
  SELECT c.relname AS table, a.attname AS name
  FROM pg_index i
  JOIN pg_class c ON c.oid = i.indrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  CROSS JOIN LATERAL unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
  JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
  WHERE n.nspname = 'public' AND i.indisprimary
  ORDER BY c.relname, k.ord`;

/** Every base table in public, with columns (attnum order) and primary key. */
export async function loadTables(db: Db): Promise<Map<string, TableInfo>> {
  const cols = (await db.unsafe(COLUMNS_SQL)) as unknown as ColumnRow[];
  const pks = (await db.unsafe(PK_SQL)) as unknown as { table: string; name: string }[];
  const out = new Map<string, TableInfo>();
  for (const r of cols) {
    let t = out.get(r.table);
    if (!t) {
      t = { name: r.table, columns: [], primaryKey: [] };
      out.set(r.table, t);
    }
    const col: ColumnInfo = {
      name: r.name,
      type: r.type,
      notNull: r.not_null,
      default: r.default,
      identity: r.identity ?? "",
      generated: r.generated ?? "",
      collatable: r.collatable,
    };
    t.columns.push(col);
  }
  for (const r of pks) out.get(r.table)?.primaryKey.push(r.name);
  return out;
}

export async function loadForeignKeys(db: Db): Promise<ForeignKey[]> {
  const rows = (await db.unsafe(`
    SELECT co.conname AS name, cl.relname AS "from", cf.relname AS "to",
           pg_get_constraintdef(co.oid) AS def, co.condeferrable AS deferrable
    FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid
    JOIN pg_class cf ON cf.oid = co.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    WHERE co.contype = 'f' AND n.nspname = 'public'
    ORDER BY 2, 1`)) as unknown as ForeignKey[];
  return rows;
}

/** Every foreign key on a public table, with its column lists (for orphanCountSql). */
export async function loadForeignKeyColumns(db: Db): Promise<ForeignKeyColumns[]> {
  const keyNames = (key: string, rel: string) =>
    `to_json(ARRAY(SELECT a.attname FROM unnest(co.${key}) WITH ORDINALITY AS k(attnum, ord)
       JOIN pg_attribute a ON a.attrelid = co.${rel} AND a.attnum = k.attnum ORDER BY k.ord))::text`;
  const rows = (await db.unsafe(`
    SELECT co.conname AS name, cl.relname AS "from", cf.relname AS "to", nf.nspname AS "toSchema",
           ${keyNames("conkey", "conrelid")} AS columns,
           ${keyNames("confkey", "confrelid")} AS "refColumns",
           co.confmatchtype::text AS "matchType"
    FROM pg_constraint co
    JOIN pg_class cl ON cl.oid = co.conrelid
    JOIN pg_class cf ON cf.oid = co.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace
    JOIN pg_namespace nf ON nf.oid = cf.relnamespace
    WHERE co.contype = 'f' AND n.nspname = 'public'
    ORDER BY 2, 1`)) as unknown as (Omit<ForeignKeyColumns, "columns" | "refColumns"> & {
    columns: string;
    refColumns: string;
  })[];
  return rows.map((r) => ({
    ...r,
    columns: JSON.parse(r.columns) as string[],
    refColumns: JSON.parse(r.refColumns) as string[],
  }));
}

export type SequenceState = { name: string; lastValue: string; isCalled: boolean };

/** Every sequence in public with its exact state (last_value + is_called). */
export async function loadSequences(db: Db): Promise<SequenceState[]> {
  const names = (await db.unsafe(`
    SELECT c.relname AS name FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'S' AND n.nspname = 'public' ORDER BY 1`)) as unknown as { name: string }[];
  const out: SequenceState[] = [];
  for (const { name } of names) {
    const [row] = (await db.unsafe(
      `SELECT last_value::text AS last_value, is_called FROM ${qualified(name)}`,
    )) as unknown as { last_value: string; is_called: boolean }[];
    out.push({ name, lastValue: row.last_value, isCalled: row.is_called });
  }
  return out;
}

export type MigrationRow = { hash: string; createdAt: string };

/** drizzle.__drizzle_migrations, or null when the journal table does not exist. */
export async function loadMigrationJournal(db: Db): Promise<MigrationRow[] | null> {
  const [exists] = (await db.unsafe(
    "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS ok",
  )) as unknown as { ok: boolean }[];
  if (!exists?.ok) return null;
  const rows = (await db.unsafe(
    "SELECT hash, created_at::text AS created_at FROM drizzle.__drizzle_migrations ORDER BY created_at, id",
  )) as unknown as { hash: string; created_at: string }[];
  return rows.map((r) => ({ hash: r.hash, createdAt: r.created_at }));
}

// ---------------------------------------------------------------------------
// Schema snapshot + comparison
// ---------------------------------------------------------------------------

export type SchemaSnapshot = {
  tables: Map<string, TableInfo>;
  constraints: Map<string, string>; // "table.name" → "contype: def"
  indexes: Map<string, string>; // "table.name" → indexdef
  enums: Map<string, string[]>;
  sequences: Map<string, string>; // name → "last_value/is_called"
  rls: Map<string, string>; // table → "on" | "off" (+ " force")
  extensions: Map<string, string>; // name → "version (schema)"
};

export async function loadSchemaSnapshot(db: Db): Promise<SchemaSnapshot> {
  const tables = await loadTables(db);
  const constraints = (await db.unsafe(`
    SELECT c.relname AS table, co.conname AS name, co.contype::text AS type,
           pg_get_constraintdef(co.oid) AS def
    FROM pg_constraint co
    JOIN pg_class c ON c.oid = co.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND co.contype <> 'n'`)) as unknown as {
    table: string;
    name: string;
    type: string;
    def: string;
  }[];
  const indexes = (await db.unsafe(
    "SELECT tablename AS table, indexname AS name, indexdef AS def FROM pg_indexes WHERE schemaname = 'public'",
  )) as unknown as { table: string; name: string; def: string }[];
  const enums = (await db.unsafe(`
    SELECT t.typname AS name, json_agg(e.enumlabel ORDER BY e.enumsortorder)::text AS labels
    FROM pg_type t
    JOIN pg_enum e ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
    GROUP BY t.typname`)) as unknown as { name: string; labels: string }[];
  const rls = (await db.unsafe(`
    SELECT c.relname AS table, c.relrowsecurity AS on, c.relforcerowsecurity AS force
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition`)) as unknown as {
    table: string;
    on: boolean;
    force: boolean;
  }[];
  const extensions = (await db.unsafe(
    "SELECT extname AS name, extversion AS version, extnamespace::regnamespace::text AS schema FROM pg_extension",
  )) as unknown as { name: string; version: string; schema: string }[];
  const sequences = await loadSequences(db);

  return {
    tables,
    constraints: new Map(constraints.map((c) => [`${c.table}.${c.name}`, `${c.type}: ${c.def}`])),
    indexes: new Map(indexes.map((i) => [`${i.table}.${i.name}`, i.def])),
    enums: new Map(enums.map((e) => [e.name, JSON.parse(e.labels) as string[]])),
    sequences: new Map(sequences.map((s) => [s.name, `${s.lastValue}/${s.isCalled}`])),
    rls: new Map(rls.map((r) => [r.table, `${r.on ? "on" : "off"}${r.force ? " force" : ""}`])),
    extensions: new Map(extensions.map((e) => [e.name, `${e.version} (${e.schema})`])),
  };
}

export type DiffSeverity = "error" | "warn" | "info";
export type SchemaDifference = {
  severity: DiffSeverity;
  kind: string;
  object: string;
  detail: string;
};

/** Extensions Supabase installs for itself; their absence on RDS is expected. */
const SUPABASE_EXTENSIONS = new Set([
  "pg_graphql",
  "pg_stat_statements",
  "pgsodium",
  "supabase_vault",
  "pgjwt",
  "pg_net",
  "pg_cron",
  "plpgsql",
]);

/**
 * Compare two snapshots. Objects that exist only on the target are reported
 * at warn/info level: pending migrations (e.g. 0065's auth_* tables) create
 * them there first. Anything the source has and the target lacks or defines
 * differently is an error.
 */
export function diffSchemas(source: SchemaSnapshot, target: SchemaSnapshot): SchemaDifference[] {
  const out: SchemaDifference[] = [];
  const push = (severity: DiffSeverity, kind: string, object: string, detail: string) =>
    out.push({ severity, kind, object, detail });

  const targetOnlyTables = new Set<string>();
  for (const name of target.tables.keys()) {
    if (!source.tables.has(name)) {
      targetOnlyTables.add(name);
      push("info", "table", name, "only on target (a migration not yet applied to the source)");
    }
  }
  const ownerOf = (key: string) => key.slice(0, key.indexOf("."));

  for (const [name, s] of source.tables) {
    const t = target.tables.get(name);
    if (!t) {
      push("error", "table", name, "missing on target");
      continue;
    }
    const tCols = new Map(t.columns.map((c) => [c.name, c]));
    for (const sc of s.columns) {
      const tc = tCols.get(sc.name);
      const obj = `${name}.${sc.name}`;
      if (!tc) {
        push("error", "column", obj, "missing on target");
        continue;
      }
      const fields: Array<[string, string, string]> = [
        ["type", sc.type, tc.type],
        ["not null", String(sc.notNull), String(tc.notNull)],
        ["default", sc.default ?? "(none)", tc.default ?? "(none)"],
        ["identity", sc.identity || "(none)", tc.identity || "(none)"],
        ["generated", sc.generated || "(none)", tc.generated || "(none)"],
      ];
      for (const [field, a, b] of fields) {
        if (a !== b) push("error", "column", obj, `${field}: source ${a} | target ${b}`);
      }
    }
    for (const tc of t.columns) {
      if (!s.columns.some((c) => c.name === tc.name)) {
        push("warn", "column", `${name}.${tc.name}`, "only on target");
      }
    }
    const sPk = s.primaryKey.join(",");
    const tPk = t.primaryKey.join(",");
    if (sPk !== tPk) push("error", "primary key", name, `source (${sPk}) | target (${tPk})`);
  }

  const keyed: Array<[string, Map<string, string>, Map<string, string>]> = [
    ["constraint", source.constraints, target.constraints],
    ["index", source.indexes, target.indexes],
  ];
  for (const [kind, s, t] of keyed) {
    for (const [key, def] of s) {
      const other = t.get(key);
      if (other === undefined) push("error", kind, key, `missing on target: ${def}`);
      else if (other !== def) push("error", kind, key, `source ${def} | target ${other}`);
    }
    for (const [key, def] of t) {
      if (s.has(key) || targetOnlyTables.has(ownerOf(key))) continue;
      push("warn", kind, key, `only on target: ${def}`);
    }
  }

  for (const [name, labels] of source.enums) {
    const other = target.enums.get(name);
    if (!other) push("error", "enum", name, "missing on target");
    else if (labels.join("|") !== other.join("|")) {
      push("error", "enum", name, `source [${labels.join(", ")}] | target [${other.join(", ")}]`);
    }
  }
  for (const name of target.enums.keys()) {
    if (!source.enums.has(name)) push("info", "enum", name, "only on target");
  }

  for (const [name, state] of source.sequences) {
    const other = target.sequences.get(name);
    if (other === undefined) push("error", "sequence", name, "missing on target");
    else if (other !== state) push("error", "sequence", name, `source ${state} | target ${other}`);
  }
  for (const name of target.sequences.keys()) {
    if (!source.sequences.has(name)) push("info", "sequence", name, "only on target");
  }

  for (const [name, state] of source.rls) {
    const other = target.rls.get(name);
    if (other !== undefined && other !== state) {
      push("info", "row level security", name, `source ${state} | target ${other}`);
    }
  }

  for (const [name, version] of source.extensions) {
    const other = target.extensions.get(name);
    if (other === undefined) {
      push(
        SUPABASE_EXTENSIONS.has(name) ? "info" : "warn",
        "extension",
        name,
        `source ${version} | not on target`,
      );
    } else if (other !== version) {
      push("info", "extension", name, `source ${version} | target ${other}`);
    }
  }
  return out;
}
