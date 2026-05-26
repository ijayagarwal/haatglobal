// @vitest-environment node
// Node env (not jsdom) so `window` is undefined and lib/env validates the
// SERVER schema — the path we want to prove fails loudly on bad input.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const VALID = {
  NODE_ENV: "test",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  ANTHROPIC_API_KEY: "sk-ant-test",
};

function stub(vars: Record<string, string>) {
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lib/env (server schema)", () => {
  it("parses a valid environment", async () => {
    stub(VALID);
    const mod = await import("@/lib/env");
    expect(mod.env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://example.supabase.co");
    expect(mod.env.KYC_PROVIDER).toBe("mock"); // default applied
  });

  it("throws loudly when a required var is missing", async () => {
    stub({ ...VALID, ANTHROPIC_API_KEY: "" });
    await expect(import("@/lib/env")).rejects.toThrow(/Invalid environment variables/);
  });

  it("throws when a URL var is malformed", async () => {
    stub({ ...VALID, NEXT_PUBLIC_SUPABASE_URL: "not-a-url" });
    await expect(import("@/lib/env")).rejects.toThrow(/valid URL/);
  });
});
