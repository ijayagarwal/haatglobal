/**
 * Rows from a raw `db.execute(sql…)` result, whatever the driver.
 *
 * postgres-js (production) returns an array-like RowList; other drivers
 * (PGlite in tests, node-postgres) return `{ rows }`. Code that reads raw
 * results goes through this so it means the same thing everywhere.
 */
export function rowsOf<T = Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: unknown } | null)?.rows;
  return Array.isArray(rows) ? (rows as T[]) : [];
}
