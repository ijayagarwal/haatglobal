// @vitest-environment node
// Smoke test for the embedding-job stub that publishListing calls.

import { describe, expect, it } from "vitest";
import { enqueueProductEmbedding } from "@/lib/ai/embeddings";

describe("enqueueProductEmbedding", () => {
  it("returns ok=true scheduled=false for a valid productId (stub: P2.C076-080 swaps in real impl)", async () => {
    const r = await enqueueProductEmbedding("11111111-1111-4111-8111-111111111111");
    expect(r.ok).toBe(true);
    expect(r.scheduled).toBe(false);
    expect(r.reason).toMatch(/stub/);
  });

  it("returns ok=false when the productId is empty", async () => {
    const r = await enqueueProductEmbedding("");
    expect(r.ok).toBe(false);
    expect(r.scheduled).toBe(false);
  });
});
