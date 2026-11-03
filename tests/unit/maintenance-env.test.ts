// @vitest-environment node
// Node env (not jsdom) so lib/env validates the SERVER schema.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const BASE = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  ANTHROPIC_API_KEY: "sk-ant-test",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
};

const KEYS = [...Object.keys(BASE), "MAINTENANCE_MODE", "MAINTENANCE_BYPASS_TOKEN"];

function stub(vars: Record<string, string>) {
  for (const k of KEYS) vi.stubEnv(k, undefined);
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
}

// The first import of lib/env (and proxy.ts) in a fresh module graph is
// slow under a loaded full-suite run; give it room.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lib/env — MAINTENANCE_MODE", () => {
  it("defaults to off", async () => {
    stub(BASE);
    const { env } = await import("@/lib/env");
    expect(env.MAINTENANCE_MODE).toBe(false);
    expect(env.MAINTENANCE_BYPASS_TOKEN).toBeUndefined();
  });

  it.each(["1", "true", "TRUE"])("%j turns it on", async (raw) => {
    stub({ ...BASE, MAINTENANCE_MODE: raw });
    const { env } = await import("@/lib/env");
    expect(env.MAINTENANCE_MODE).toBe(true);
  });

  it.each(["", "0", "false"])("%j keeps it off", async (raw) => {
    stub({ ...BASE, MAINTENANCE_MODE: raw });
    const { env } = await import("@/lib/env");
    expect(env.MAINTENANCE_MODE).toBe(false);
  });

  it("fails boot on an unrecognised value instead of guessing", async () => {
    stub({ ...BASE, MAINTENANCE_MODE: "ture" });
    await expect(import("@/lib/env")).rejects.toThrow(/MAINTENANCE_MODE must be/);
  });
});

describe("lib/env — MAINTENANCE_BYPASS_TOKEN", () => {
  it("accepts a 24+ character URL-safe token", async () => {
    const token = "0123456789abcdef01234567";
    stub({ ...BASE, MAINTENANCE_MODE: "1", MAINTENANCE_BYPASS_TOKEN: token });
    const { env } = await import("@/lib/env");
    expect(env.MAINTENANCE_BYPASS_TOKEN).toBe(token);
  });

  it("treats a blank line as unset", async () => {
    stub({ ...BASE, MAINTENANCE_BYPASS_TOKEN: "" });
    const { env } = await import("@/lib/env");
    expect(env.MAINTENANCE_BYPASS_TOKEN).toBeUndefined();
  });

  it("rejects a token shorter than 24 characters", async () => {
    stub({ ...BASE, MAINTENANCE_BYPASS_TOKEN: "x".repeat(23) });
    await expect(import("@/lib/env")).rejects.toThrow(/at least 24 characters/);
  });

  it("rejects characters that do not survive a query string", async () => {
    stub({ ...BASE, MAINTENANCE_BYPASS_TOKEN: "abc+def/ghi=jkl+mno/pqr=stu" });
    await expect(import("@/lib/env")).rejects.toThrow(/URL-safe/);
  });
});
