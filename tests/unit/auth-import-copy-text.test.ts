// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  type CopyField,
  copyRowsToRecords,
  encodeCopyText,
  parseCopyText,
} from "@/scripts/aws/lib/copy-text";

describe("parseCopyText", () => {
  it("splits rows on newlines and fields on tabs", () => {
    expect(parseCopyText("a\tb\tc\n1\t2\t3\n")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("reads \\N as NULL and an empty field as an empty string", () => {
    expect(parseCopyText("\\N\t\tx\n")).toEqual([[null, "", "x"]]);
    expect(parseCopyText("\t\n")).toEqual([["", ""]]);
  });

  it("treats \\N as NULL only when it is the whole field", () => {
    expect(parseCopyText("\\\\N\ta\\Nb\t\\N\n")).toEqual([["\\N", "aNb", null]]);
  });

  it("decodes the single-character escapes", () => {
    expect(parseCopyText("\\b\\f\\n\\r\\t\\v\\\\\n")).toEqual([["\b\f\n\r\t\v\\"]]);
  });

  it("decodes octal escapes of 1 to 3 digits", () => {
    expect(parseCopyText("\\101\\7\\0\\1012\n")).toEqual([["A\u0007\u0000A2"]]);
  });

  it("decodes hex escapes of 1 or 2 digits, and \\x without a digit is x", () => {
    expect(parseCopyText("\\x41\\x4\\xZ\n")).toEqual([["A\u0004xZ"]]);
  });

  it("keeps the byte after a backslash for any other character", () => {
    expect(parseCopyText("\\q\\.\\'\n")).toEqual([["q.'"]]);
  });

  it("never splits on an escaped tab or an escaped raw newline", () => {
    expect(parseCopyText("a\\\tb\tc\n")).toEqual([["a\tb", "c"]]);
    expect(parseCopyText("a\\\nb\tc\n")).toEqual([["a\nb", "c"]]);
  });

  it("decodes UTF-8, including bytes spelled as octal escapes", () => {
    expect(parseCopyText("हाट\tÇa\n")).toEqual([["हाट", "Ça"]]);
    expect(parseCopyText("\\303\\251\n")).toEqual([["é"]]);
  });

  it("throws on invalid UTF-8", () => {
    expect(() => parseCopyText("\\303\n")).toThrow(/not valid UTF-8/);
  });

  it("throws on a lone backslash at the end of a line", () => {
    expect(() => parseCopyText(new Uint8Array([0x61, 0x5c]))).toThrow(/lone backslash/);
  });

  it("accepts \\n, \\r\\n and \\r line ends and a missing final newline", () => {
    expect(parseCopyText("a\r\nb\rc\nd")).toEqual([["a"], ["b"], ["c"], ["d"]]);
  });

  it("stops at the \\. end-of-data line", () => {
    expect(parseCopyText("a\n\\.\nb\n")).toEqual([["a"]]);
  });

  it("returns no rows for empty input, and one empty field for an empty line", () => {
    expect(parseCopyText("")).toEqual([]);
    expect(parseCopyText("\n")).toEqual([[""]]);
  });

  it("reads a Buffer the same as a string", () => {
    expect(parseCopyText(Buffer.from("x\t\\N\n", "utf8"))).toEqual([["x", null]]);
  });

  it("restores jsonb text exactly as Postgres 17 COPY wrote it", () => {
    // Bytes captured from `COPY auth.users TO STDOUT` on a Postgres 17 test
    // cluster: the jsonb's own \t, \\ and \n escapes come out doubled.
    const line = '{"name": "Ça va\\\\ttab\\\\\\\\back\\\\nline हाट", "intent": "seller"}\n';
    const [[json]] = parseCopyText(line);
    expect(JSON.parse(json as string)).toEqual({
      name: "Ça va\ttab\\back\nline हाट",
      intent: "seller",
    });
  });
});

describe("encodeCopyText", () => {
  it("escapes the way COPY TO does", () => {
    expect(encodeCopyText([["a\tb", null, "c\\d\ne", ""]])).toBe("a\\tb\t\\N\tc\\\\d\\ne\t\n");
  });

  it("round-trips through parseCopyText", () => {
    // Deterministic pseudo-random strings over the characters that matter.
    const alphabet = [
      "a",
      "Z",
      "0",
      "\\",
      "\t",
      "\n",
      "\r",
      "\b",
      "\f",
      "\v",
      "N",
      ".",
      "é",
      "ह",
      " ",
    ];
    let seed = 42;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed;
    };
    const rows: CopyField[][] = [];
    for (let r = 0; r < 200; r++) {
      const row: CopyField[] = [];
      for (let f = 0; f < 4; f++) {
        if (next() % 7 === 0) {
          row.push(null);
          continue;
        }
        const len = next() % 12;
        let s = "";
        for (let i = 0; i < len; i++) s += alphabet[next() % alphabet.length];
        row.push(s);
      }
      rows.push(row);
    }
    expect(parseCopyText(encodeCopyText(rows))).toEqual(rows);
  });
});

describe("copyRowsToRecords", () => {
  it("names each field by its column", () => {
    expect(copyRowsToRecords([["1", null]], ["id", "email"], "t.copy")).toEqual([
      { id: "1", email: null },
    ]);
  });

  it("refuses a row with a different number of fields", () => {
    expect(() => copyRowsToRecords([["1", "2"], ["3"]], ["a", "b"], "t.copy")).toThrow(
      /t\.copy: row 2 has 1 fields, expected 2/,
    );
  });
});
