// @vitest-environment node
import { describe, expect, it } from "vitest";
import { safeInternalPath } from "@/lib/security/safe-path";

describe("safeInternalPath", () => {
  it("keeps same-site paths, query and hash included", () => {
    expect(safeInternalPath("/seller")).toBe("/seller");
    expect(safeInternalPath("/checkout?step=2#pay")).toBe("/checkout?step=2#pay");
  });

  it("refuses anything a browser would read as another site", () => {
    expect(safeInternalPath("//evil.com")).toBe("/");
    expect(safeInternalPath("/\\evil.com")).toBe("/");
    expect(safeInternalPath("https://evil.com")).toBe("/");
    expect(safeInternalPath("javascript:alert(1)")).toBe("/");
    expect(safeInternalPath("/\r\nLocation: https://evil.com")).toBe("/");
    expect(safeInternalPath("/%0d%0a")).toBe("/%0d%0a"); // encoded stays inert
  });

  it("falls back on empty input", () => {
    expect(safeInternalPath(null)).toBe("/");
    expect(safeInternalPath(undefined, "/account")).toBe("/account");
    expect(safeInternalPath("")).toBe("/");
  });
});
