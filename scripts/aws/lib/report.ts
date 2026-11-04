/**
 * Plain-text tables for the migration tools' output. Pure
 * (tests/unit/migrate-report.test.ts). ASCII only, so the output reads the
 * same in Windows PowerShell and in a pasted log.
 */

export function formatTable(
  headers: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): string {
  const widths = headers.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? "").length)));
  const line = (cells: readonly string[]) =>
    cells
      .map((c, i) => (i === cells.length - 1 ? c : c.padEnd(widths[i])))
      .join("  ")
      .trimEnd();
  return [line(headers), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

export type CheckStatus = "GO" | "NO-GO" | "WARN" | "SKIP";
export type CheckResult = { check: string; status: CheckStatus; detail: string };

/** GO only when nothing is NO-GO. WARN and SKIP never block on their own. */
export function overallVerdict(results: readonly CheckResult[]): "GO" | "NO-GO" {
  return results.some((r) => r.status === "NO-GO") ? "NO-GO" : "GO";
}

export function formatGoNoGo(results: readonly CheckResult[]): string {
  const table = formatTable(
    ["Check", "Status", "Detail"],
    results.map((r) => [r.check, r.status, r.detail]),
  );
  const verdict = overallVerdict(results);
  const counts = (["GO", "WARN", "SKIP", "NO-GO"] as const)
    .map((s) => `${results.filter((r) => r.status === s).length} ${s}`)
    .join(", ");
  return `${table}\n\nOVERALL: ${verdict} (${counts})`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

/** Truncate long values (URLs, statements) for one-line output. */
export function clip(text: string, max = 120): string {
  return text.length <= max ? text : `${text.slice(0, max - 3)}...`;
}
