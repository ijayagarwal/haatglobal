/**
 * SQL text builders for the migration commands. Pure: no connections, so
 * every statement the tools send can be unit-tested
 * (tests/unit/migrate-sql.test.ts).
 *
 * Only identifiers read from the catalogs are interpolated, always through
 * quoteIdent. Values go through bind parameters.
 */

export const SCHEMA = "public";

export function quoteIdent(name: string): string {
  return `"${name.replace(/"/g, '""')}"`;
}

export function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function qualified(table: string, schema = SCHEMA): string {
  return `${quoteIdent(schema)}.${quoteIdent(table)}`;
}

export type ColumnInfo = {
  name: string;
  /** format_type() output, e.g. "character varying(255)", "vector(1536)". */
  type: string;
  notNull: boolean;
  default: string | null;
  /** pg_attribute.attidentity: "" | "a" (ALWAYS) | "d" (BY DEFAULT). */
  identity: string;
  /** pg_attribute.attgenerated: "" | "s" (stored) | "v" (virtual, PG18). */
  generated: string;
  /** True for text-like types, which sort by collation. */
  collatable: boolean;
};

export type TableInfo = {
  name: string;
  /** In attnum order. */
  columns: ColumnInfo[];
  /** Primary-key column names in key order; [] when the table has none. */
  primaryKey: string[];
};

/**
 * Columns COPY moves: everything except generated columns, which the target
 * computes itself (COPY FROM rejects them). Identity columns ARE copied —
 * COPY FROM writes the given values even for GENERATED ALWAYS, like
 * OVERRIDING SYSTEM VALUE — and their sequences are set afterwards.
 */
export function copyColumns(table: TableInfo): string[] {
  return table.columns.filter((c) => c.generated === "").map((c) => c.name);
}

export function copyOutSql(table: string, columns: readonly string[]): string {
  return `COPY ${qualified(table)} (${columns.map(quoteIdent).join(", ")}) TO STDOUT`;
}

export function copyInSql(table: string, columns: readonly string[]): string {
  return `COPY ${qualified(table)} (${columns.map(quoteIdent).join(", ")}) FROM STDIN`;
}

/**
 * One TRUNCATE for every table, so foreign keys among them never block it.
 * Deliberately no CASCADE: a table outside the list that references one
 * inside it makes Postgres refuse, instead of silently emptying it.
 */
export function truncateSql(tables: readonly string[]): string {
  return `TRUNCATE TABLE ${tables.map((t) => qualified(t)).join(", ")}`;
}

/** Byte order, so both servers sort text keys identically whatever their locale. */
function orderTerm(expr: string, collatable: boolean): string {
  return collatable ? `${expr} COLLATE "C"` : expr;
}

/**
 * Text of one row for hashing: the chosen columns sorted by NAME (so the
 * physical column order on either server cannot matter), each cast to text
 * and passed through quote_nullable — NULL becomes the bare word NULL and
 * every value becomes a quoted literal, so NULL and '' never collide and
 * the joined text is unambiguous.
 */
export function rowTextExpr(columns: readonly string[], alias = "x"): string {
  const sorted = [...columns].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (sorted.length === 0) return "''";
  return sorted.map((c) => `quote_nullable(${alias}.${quoteIdent(c)}::text)`).join(" || ',' || ");
}

export type DigestPlan = {
  sql: string;
  /** Columns that went into the row text, sorted by name. */
  columns: string[];
  /** What the rows were ordered by, for the report. */
  orderBy: string[];
};

/**
 * Row count + md5 over every row's text in primary-key order. Generated
 * columns are included (the target recomputes them, so they must agree too).
 * `exclude` drops columns from the row text only; ordering still uses the
 * primary key. Without a primary key, rows are ordered by their own text.
 *
 * The result depends on session settings (TimeZone, DateStyle,
 * extra_float_digits, …): both sides must run SESSION_SETTINGS first.
 */
export function digestSql(table: TableInfo, exclude: ReadonlySet<string> = new Set()): DigestPlan {
  const columns = table.columns
    .map((c) => c.name)
    .filter((c) => !exclude.has(c))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const rowText = rowTextExpr(columns);
  const byName = new Map(table.columns.map((c) => [c.name, c]));
  const order =
    table.primaryKey.length > 0
      ? table.primaryKey.map((k) =>
          orderTerm(`x.${quoteIdent(k)}`, byName.get(k)?.collatable ?? false),
        )
      : [orderTerm(`(${rowText})`, true)];
  const sql =
    `SELECT count(*)::text AS n, ` +
    `md5(coalesce(string_agg(${rowText}, E'\\n' ORDER BY ${order.join(", ")}), '')) AS md5 ` +
    `FROM ${qualified(table.name)} AS x`;
  return {
    sql,
    columns,
    orderBy: table.primaryKey.length > 0 ? table.primaryKey : ["(row text)"],
  };
}

export function countSql(table: string): string {
  return `SELECT count(*)::text AS n FROM ${qualified(table)}`;
}

/**
 * Session settings both sides of every comparison run with. Values are cast
 * to text with these, so identical settings are what make an md5 on Supabase
 * comparable with one on RDS — and what makes COPY text round-trip exactly.
 */
export const SESSION_SETTINGS: ReadonlyArray<readonly [string, string]> = [
  ["TimeZone", "UTC"],
  ["DateStyle", "ISO, YMD"],
  ["IntervalStyle", "postgres"],
  ["extra_float_digits", "3"],
  ["bytea_output", "hex"],
  ["search_path", "public"],
  ["statement_timeout", "0"],
  ["idle_in_transaction_session_timeout", "0"],
  ["lock_timeout", "60s"],
];

/** One statement that applies SESSION_SETTINGS (transaction-local when `local`). */
export function sessionSettingsSql(local: boolean): string {
  const calls = SESSION_SETTINGS.map(
    ([k, v]) => `set_config(${quoteLiteral(k)}, ${quoteLiteral(v)}, ${local ? "true" : "false"})`,
  );
  return `SELECT ${calls.join(", ")}`;
}

export type ForeignKey = {
  name: string;
  from: string;
  to: string;
  def: string;
  deferrable: boolean;
};

/** A foreign key with its columns, for the orphan check (loadForeignKeyColumns). */
export type ForeignKeyColumns = {
  name: string;
  from: string;
  to: string;
  toSchema: string;
  /** Referencing columns, in key order. */
  columns: string[];
  /** Referenced columns, in the same order. */
  refColumns: string[];
  /** pg_constraint.confmatchtype: "s" (SIMPLE, the default), "f" (FULL), "p" (PARTIAL). */
  matchType: string;
};

/**
 * Rows of `fk.from` that break `fk`: the check the foreign-key triggers would
 * have made, for a load done with session_replication_role = replica (those
 * triggers do not fire then). MATCH SIMPLE: a row with any NULL key column
 * passes. MATCH FULL: all NULL passes, a mix of NULL and non-NULL fails.
 */
export function orphanCountSql(fk: ForeignKeyColumns): string {
  if (fk.columns.length === 0 || fk.columns.length !== fk.refColumns.length) {
    throw new Error(`foreign key ${fk.name}: column lists do not match`);
  }
  const child = fk.columns.map((c) => `c.${quoteIdent(c)}`);
  const joined = fk.columns
    .map((c, i) => `p.${quoteIdent(fk.refColumns[i] as string)} = c.${quoteIdent(c)}`)
    .join(" AND ");
  const missing = `NOT EXISTS (SELECT 1 FROM ${qualified(fk.to, fk.toSchema)} AS p WHERE ${joined})`;
  const allSet = child.map((c) => `${c} IS NOT NULL`).join(" AND ");
  const where =
    fk.matchType === "f"
      ? `NOT (${child.map((c) => `${c} IS NULL`).join(" AND ")}) AND (${child.map((c) => `${c} IS NULL`).join(" OR ")} OR ${missing})`
      : `${allSet} AND ${missing}`;
  return `SELECT count(*)::text AS n FROM ${qualified(fk.from)} AS c WHERE ${where}`;
}

/**
 * Load order when foreign keys are enforced (the fallback when
 * session_replication_role cannot be set): referenced tables first.
 * Self-references are fine inside one COPY (checks run at statement end).
 * Tables caught in a cycle come back in `cyclic`, with the constraints that
 * close the cycle, which the caller drops and re-adds around the load.
 */
export function topoOrder(
  tables: readonly string[],
  fks: readonly ForeignKey[],
): { order: string[]; cyclic: string[]; cycleConstraints: ForeignKey[] } {
  const set = new Set(tables);
  const deps = new Map<string, Set<string>>(tables.map((t) => [t, new Set<string>()]));
  for (const fk of fks) {
    if (!set.has(fk.from) || !set.has(fk.to) || fk.from === fk.to) continue;
    deps.get(fk.from)?.add(fk.to);
  }
  const order: string[] = [];
  const done = new Set<string>();
  const sorted = [...tables].sort();
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const t of sorted) {
      if (done.has(t)) continue;
      const pending = [...(deps.get(t) ?? [])].filter((d) => !done.has(d));
      if (pending.length === 0) {
        order.push(t);
        done.add(t);
        progressed = true;
      }
    }
  }
  const cyclic = sorted.filter((t) => !done.has(t));
  const cyclicSet = new Set(cyclic);
  const cycleConstraints = fks.filter(
    (fk) => cyclicSet.has(fk.from) && cyclicSet.has(fk.to) && fk.from !== fk.to,
  );
  return { order: [...order, ...cyclic], cyclic, cycleConstraints };
}

/** Types whose text could hold a URL: text, varchar, char, json(b), citext and their arrays. */
export function isScannableType(type: string): boolean {
  const base = type.replace(/\[\]$/, "").replace(/\(\d+\)$/, "");
  return ["text", "character varying", "character", "json", "jsonb", "citext"].includes(base);
}

/**
 * One query per table: for every scannable column, how many rows match any
 * of the (Postgres ARE, case-insensitive) patterns.
 */
export function remainingScanSql(
  table: string,
  columns: readonly string[],
  patterns: readonly string[],
): string {
  const cond = (c: string) =>
    patterns.map((p) => `${quoteIdent(c)}::text ~* ${quoteLiteral(p)}`).join(" OR ");
  const counts = columns.map(
    (c, i) => `count(*) FILTER (WHERE ${cond(c)})::text AS ${quoteIdent(`c${i}`)}`,
  );
  return `SELECT ${counts.join(", ")} FROM ${qualified(table)}`;
}
