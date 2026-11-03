/**
 * Postgres COPY text format: the default output of `COPY … TO STDOUT`, which
 * is how the production backup writes db/<schema>.<table>.copy. Pure
 * (tests/unit/auth-import-copy-text.test.ts).
 *
 * Shared by the migration tools. import-auth reads the backup's auth tables
 * with it, and any other tool that reads those files should use it too.
 *
 * The format (PostgreSQL 17 docs, COPY → "Text Format"):
 *   - one row per line; a line ends at an unescaped \n, \r\n or \r;
 *   - fields are separated by a tab;
 *   - a field whose raw text is exactly \N is NULL ("\\N" is the two
 *     characters \ and N);
 *   - escapes: \b \f \n \r \t \v, \\ for a backslash, \ plus 1-3 octal
 *     digits, \x plus 1-2 hex digits; a backslash before any other byte
 *     (including a tab or a raw newline) stands for that byte;
 *   - a line that is exactly \. ends the data.
 *
 * Escapes decode to bytes, so octal or hex escapes may spell a multi-byte
 * UTF-8 character. Each field is decoded as UTF-8 last, and invalid UTF-8
 * throws: the backup is written in UTF8, so it means a damaged file.
 */

const TAB = 0x09;
const LF = 0x0a;
const CR = 0x0d;
const BACKSLASH = 0x5c;
const DOT = 0x2e;
const UPPER_N = 0x4e;

export type CopyField = string | null;
export type CopyRow = CopyField[];

const utf8 = new TextDecoder("utf-8", { fatal: true });

function isOctal(b: number | undefined): b is number {
  return b !== undefined && b >= 0x30 && b <= 0x37;
}

function hexValue(b: number | undefined): number {
  if (b === undefined) return -1;
  if (b >= 0x30 && b <= 0x39) return b - 0x30;
  if (b >= 0x41 && b <= 0x46) return b - 0x41 + 10;
  if (b >= 0x61 && b <= 0x66) return b - 0x61 + 10;
  return -1;
}

const SIMPLE_ESCAPES: Record<number, number> = {
  98: 0x08, // \b
  102: 0x0c, // \f
  110: LF, // \n
  114: CR, // \r
  116: TAB, // \t
  118: 0x0b, // \v
};

/** Split into lines at unescaped line ends. An escaped CR or LF stays in its line. */
function splitLines(bytes: Uint8Array): Uint8Array[] {
  const lines: Uint8Array[] = [];
  let start = 0;
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b === BACKSLASH) {
      i += 2;
      continue;
    }
    if (b === LF || b === CR) {
      lines.push(bytes.subarray(start, i));
      i += b === CR && bytes[i + 1] === LF ? 2 : 1;
      start = i;
      continue;
    }
    i++;
  }
  if (start < bytes.length) lines.push(bytes.subarray(start));
  return lines;
}

function decodeField(raw: Uint8Array, line: number, field: number): CopyField {
  if (raw.length === 2 && raw[0] === BACKSLASH && raw[1] === UPPER_N) return null;
  const out = new Uint8Array(raw.length);
  let o = 0;
  for (let j = 0; j < raw.length; j++) {
    const c = raw[j];
    if (c !== BACKSLASH) {
      out[o++] = c;
      continue;
    }
    j++;
    if (j >= raw.length) {
      throw new Error(`COPY text: line ${line}, field ${field} ends with a lone backslash.`);
    }
    const e = raw[j];
    if (isOctal(e)) {
      let value = e - 0x30;
      for (let k = 0; k < 2 && isOctal(raw[j + 1]); k++) {
        j++;
        value = value * 8 + (raw[j] - 0x30);
      }
      // Postgres keeps the low byte of \400-\777, as here.
      out[o++] = value & 0xff;
    } else if (e === 0x78 && hexValue(raw[j + 1]) >= 0) {
      j++;
      let value = hexValue(raw[j]);
      if (hexValue(raw[j + 1]) >= 0) {
        j++;
        value = value * 16 + hexValue(raw[j]);
      }
      out[o++] = value;
    } else {
      out[o++] = SIMPLE_ESCAPES[e] ?? e;
    }
  }
  try {
    return utf8.decode(out.subarray(0, o));
  } catch {
    throw new Error(`COPY text: line ${line}, field ${field} is not valid UTF-8.`);
  }
}

function parseLine(line: Uint8Array, lineNo: number): CopyRow {
  const fields: CopyRow = [];
  let start = 0;
  for (let j = 0; j <= line.length; j++) {
    if (j === line.length || line[j] === TAB) {
      fields.push(decodeField(line.subarray(start, j), lineNo, fields.length + 1));
      start = j + 1;
    } else if (line[j] === BACKSLASH && j + 1 < line.length) {
      j++; // the escaped byte is data, even a tab
    }
  }
  return fields;
}

/** Parse COPY text output into rows of fields (NULL as null). */
export function parseCopyText(input: Uint8Array | string): CopyRow[] {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const rows: CopyRow[] = [];
  const lines = splitLines(bytes);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n];
    if (line.length === 2 && line[0] === BACKSLASH && line[1] === DOT) break;
    rows.push(parseLine(line, n + 1));
  }
  return rows;
}

function escapeField(value: CopyField): string {
  if (value === null) return "\\N";
  let out = "";
  for (const ch of value) {
    switch (ch) {
      case "\\":
        out += "\\\\";
        break;
      case "\t":
        out += "\\t";
        break;
      case "\n":
        out += "\\n";
        break;
      case "\r":
        out += "\\r";
        break;
      case "\b":
        out += "\\b";
        break;
      case "\f":
        out += "\\f";
        break;
      case "\v":
        out += "\\v";
        break;
      default:
        out += ch;
    }
  }
  return out;
}

/** Rows → COPY text, escaped the way Postgres's COPY TO writes it. */
export function encodeCopyText(rows: ReadonlyArray<readonly CopyField[]>): string {
  return rows.map((row) => `${row.map(escapeField).join("\t")}\n`).join("");
}

/**
 * Name each row's fields. Every row must have exactly `columns.length`
 * fields: a different count means the file was written with another column
 * layout, and guessing which field is which would import wrong data.
 */
export function copyRowsToRecords(
  rows: readonly CopyRow[],
  columns: readonly string[],
  what: string,
): Record<string, CopyField>[] {
  return rows.map((row, i) => {
    if (row.length !== columns.length) {
      throw new Error(
        `${what}: row ${i + 1} has ${row.length} fields, expected ${columns.length}. The file was written with a different column layout.`,
      );
    }
    const record: Record<string, CopyField> = {};
    columns.forEach((c, j) => {
      record[c] = row[j];
    });
    return record;
  });
}
