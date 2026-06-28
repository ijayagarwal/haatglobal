/**
 * Minimal RFC 4180 CSV parser for the bulk-listing importer.
 *
 * Sellers upload a CSV exported from Excel / Google Sheets, so we need to
 * handle quoted fields (which may contain commas, newlines, and escaped
 * "" quotes), CRLF / LF / CR line endings, and a leading UTF-8 BOM that
 * Excel likes to prepend. Pure + dependency-free so it runs identically in
 * the browser preview and the server re-validation, and is unit-testable.
 */

/** Parse CSV text into a grid of string cells. No header interpretation. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, ""); // strip a leading BOM
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      endField();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      endRow();
      i += text[i + 1] === "\n" ? 2 : 1;
      continue;
    }
    if (ch === "\n") {
      endRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  // Flush the final field/row. A file ending in a newline leaves an empty
  // trailing row, which we drop below.
  endRow();
  return rows.filter((r, idx) => !(idx === rows.length - 1 && r.length === 1 && r[0] === ""));
}

export type CsvRecords = {
  /** Header cells, trimmed + lower-cased. */
  headers: string[];
  /** One record per non-blank data row, keyed by header. Values trimmed. */
  records: Array<Record<string, string>>;
};

/**
 * Parse CSV into header-keyed records. The first row is the header; blank
 * data rows (every cell empty) are skipped so a stray trailing newline or
 * spacer row doesn't become an empty draft.
 */
export function csvToRecords(text: string): CsvRecords {
  const rows = parseCsv(text);
  if (rows.length === 0) return { headers: [], records: [] };
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const records = rows
    .slice(1)
    .filter((r) => r.some((c) => c.trim() !== ""))
    .map((r) => {
      const rec: Record<string, string> = {};
      headers.forEach((h, idx) => {
        rec[h] = (r[idx] ?? "").trim();
      });
      return rec;
    });
  return { headers, records };
}
