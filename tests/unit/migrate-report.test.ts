// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  clip,
  formatBytes,
  formatDuration,
  formatGoNoGo,
  formatTable,
  overallVerdict,
} from "@/scripts/aws/lib/report";

describe("formatTable", () => {
  it("pads every column but the last, with a dashed rule", () => {
    expect(
      formatTable(
        ["Check", "Status", "Detail"],
        [
          ["source", "GO", "Postgres 17.6"],
          ["S3 public bucket", "NO-GO", "AccessDenied"],
        ],
      ),
    ).toBe(
      [
        "Check             Status  Detail",
        "----------------  ------  -------------",
        "source            GO      Postgres 17.6",
        "S3 public bucket  NO-GO   AccessDenied",
      ].join("\n"),
    );
  });
});

describe("go / no-go", () => {
  it("is GO when only GO, WARN and SKIP appear", () => {
    const results = [
      { check: "a", status: "GO" as const, detail: "" },
      { check: "b", status: "WARN" as const, detail: "" },
      { check: "c", status: "SKIP" as const, detail: "" },
    ];
    expect(overallVerdict(results)).toBe("GO");
    expect(formatGoNoGo(results)).toMatch(/OVERALL: GO \(1 GO, 1 WARN, 1 SKIP, 0 NO-GO\)$/);
  });

  it("is NO-GO when any check is NO-GO", () => {
    const results = [
      { check: "a", status: "GO" as const, detail: "fine" },
      { check: "media domain", status: "NO-GO" as const, detail: "HEAD -> 404" },
    ];
    const out = formatGoNoGo(results);
    expect(out).toContain("media domain  NO-GO   HEAD -> 404");
    expect(out).toMatch(/OVERALL: NO-GO \(1 GO, 0 WARN, 0 SKIP, 1 NO-GO\)$/);
  });
});

describe("small formatters", () => {
  it("formats bytes and durations", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(207 * 1024 * 1024)).toBe("207.0 MB");
    expect(formatDuration(250)).toBe("250 ms");
    expect(formatDuration(1500)).toBe("1.5 s");
    expect(formatDuration(125_000)).toBe("2 min 5 s");
  });

  it("clips long text with an ASCII ellipsis", () => {
    expect(clip("abcdef", 5)).toBe("ab...");
    expect(clip("abc", 5)).toBe("abc");
  });
});
