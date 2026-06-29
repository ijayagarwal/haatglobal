import { describe, expect, it } from "vitest";
import { buildIndexNowPayload, INDEXNOW_KEY } from "@/lib/seo/indexnow";

describe("buildIndexNowPayload", () => {
  it("sets host, key, and keyLocation from the site", () => {
    const p = buildIndexNowPayload(["https://haatglobal.com/products/x"]);
    expect(p.host).toBe("haatglobal.com");
    expect(p.key).toBe(INDEXNOW_KEY);
    expect(p.keyLocation).toBe(`https://haatglobal.com/${INDEXNOW_KEY}.txt`);
  });

  it("keeps only https URLs (drops dev / localhost)", () => {
    const p = buildIndexNowPayload([
      "https://haatglobal.com/a",
      "http://localhost:3000/b",
      "https://haatglobal.com/c",
    ]);
    expect(p.urlList).toEqual(["https://haatglobal.com/a", "https://haatglobal.com/c"]);
  });

  it("can produce an empty urlList", () => {
    expect(buildIndexNowPayload([]).urlList).toEqual([]);
    expect(buildIndexNowPayload(["http://x/y"]).urlList).toEqual([]);
  });

  it("uses a syntactically valid IndexNow key (8–128 hex chars)", () => {
    expect(INDEXNOW_KEY).toMatch(/^[a-f0-9]{8,128}$/);
  });
});
