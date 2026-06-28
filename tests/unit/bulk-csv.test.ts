import { describe, expect, it } from "vitest";
import { csvToRecords, parseCsv } from "@/lib/seller/bulk-csv";

describe("parseCsv", () => {
  it("parses a simple grid", () => {
    expect(parseCsv("a,b,c\n1,2,3")).toEqual([
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });

  it("keeps commas inside quoted fields", () => {
    expect(parseCsv('a,"b,c",d')).toEqual([["a", "b,c", "d"]]);
  });

  it("keeps newlines inside quoted fields", () => {
    expect(parseCsv('"line1\nline2",x')).toEqual([["line1\nline2", "x"]]);
  });

  it("unescapes doubled quotes", () => {
    expect(parseCsv('"she said ""hi""",y')).toEqual([['she said "hi"', "y"]]);
  });

  it("handles CRLF endings and drops a trailing empty row", () => {
    expect(parseCsv("a,b\r\nc,d\r\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("handles bare CR endings", () => {
    expect(parseCsv("a,b\rc,d")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("strips a leading UTF-8 BOM", () => {
    expect(parseCsv(`${String.fromCharCode(0xfeff)}a,b`)).toEqual([["a", "b"]]);
  });
});

describe("csvToRecords", () => {
  it("lower-cases headers and maps each data row, skipping blank rows", () => {
    const { headers, records } = csvToRecords("Title,Price\nHello there,10\n\n  ,  \nWorld,20");
    expect(headers).toEqual(["title", "price"]);
    expect(records).toEqual([
      { title: "Hello there", price: "10" },
      { title: "World", price: "20" },
    ]);
  });

  it("returns empty for an empty file", () => {
    expect(csvToRecords("")).toEqual({ headers: [], records: [] });
  });

  it("fills missing trailing cells with empty strings", () => {
    const { records } = csvToRecords("a,b,c\n1,2");
    expect(records).toEqual([{ a: "1", b: "2", c: "" }]);
  });
});
