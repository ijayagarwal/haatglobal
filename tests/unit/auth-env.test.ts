// @vitest-environment node
// Node env (not jsdom) so lib/env validates the SERVER schema.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SUPABASE = {
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
};

const BASE = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  ANTHROPIC_API_KEY: "sk-ant-test",
};

const HAAT_AUTH = {
  AUTH_PROVIDER: "haat",
  BETTER_AUTH_SECRET: "x".repeat(48),
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
};

const S3 = {
  STORAGE_PROVIDER: "s3",
  S3_REGION: "eu-west-2",
  S3_PUBLIC_BUCKET: "haat-media",
  S3_PRIVATE_BUCKET: "haat-private",
  MEDIA_PUBLIC_BASE_URL: "https://media.haatglobal.com",
};

const ALL_KEYS = [
  ...Object.keys(SUPABASE),
  ...Object.keys(BASE),
  ...Object.keys(HAAT_AUTH),
  ...Object.keys(S3),
  "ORDER_LINK_SECRET",
  "RESEND_API_KEY",
];

/** Clear every key this suite touches, then set exactly `vars`. */
function stub(vars: Record<string, string>) {
  for (const k of ALL_KEYS) vi.stubEnv(k, undefined);
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
}

// The first import of lib/env in a fresh module graph is slow under a
// loaded full-suite run; give it room.
vi.setConfig({ testTimeout: 30_000 });

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lib/env — AUTH_PROVIDER", () => {
  it("defaults to supabase", async () => {
    stub({ ...BASE, ...SUPABASE });
    const { env } = await import("@/lib/env");
    expect(env.AUTH_PROVIDER).toBe("supabase");
  });

  it("boots haat + s3 with no Supabase variables at all", async () => {
    stub({ ...BASE, ...HAAT_AUTH, ...S3, ORDER_LINK_SECRET: "haat-order-link:old-service-key" });
    const { env } = await import("@/lib/env");
    expect(env.AUTH_PROVIDER).toBe("haat");
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it("treats blank Supabase lines as unset in haat + s3 mode", async () => {
    stub({
      ...BASE,
      ...HAAT_AUTH,
      ...S3,
      ORDER_LINK_SECRET: "haat-order-link:old-service-key",
      NEXT_PUBLIC_SUPABASE_URL: "",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
      SUPABASE_SERVICE_ROLE_KEY: "",
    });
    const { env } = await import("@/lib/env");
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
  });

  it("requires ORDER_LINK_SECRET once the service-role key is gone", async () => {
    stub({ ...BASE, ...HAAT_AUTH, ...S3 });
    await expect(import("@/lib/env")).rejects.toThrow(/ORDER_LINK_SECRET is required/);
  });

  it("still requires Supabase while storage stays on Supabase", async () => {
    stub({ ...BASE, ...HAAT_AUTH });
    await expect(import("@/lib/env")).rejects.toThrow(/NEXT_PUBLIC_SUPABASE_URL is required/);
  });

  it("still requires Supabase while auth stays on Supabase", async () => {
    stub({ ...BASE, ...S3 });
    await expect(import("@/lib/env")).rejects.toThrow(/SUPABASE_SERVICE_ROLE_KEY is required/);
  });

  it("supabase mode keeps every Supabase variable mandatory", async () => {
    for (const key of Object.keys(SUPABASE)) {
      vi.resetModules();
      stub({ ...BASE, ...SUPABASE, [key]: "" });
      await expect(import("@/lib/env")).rejects.toThrow(new RegExp(`${key} is required`));
    }
  });

  it("supabase mode still rejects a malformed Supabase URL", async () => {
    stub({ ...BASE, ...SUPABASE, NEXT_PUBLIC_SUPABASE_URL: "not-a-url" });
    await expect(import("@/lib/env")).rejects.toThrow(/valid URL/);
  });

  it("haat mode requires the Better Auth secret and the Google client", async () => {
    for (const key of ["BETTER_AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) {
      vi.resetModules();
      stub({ ...BASE, ...SUPABASE, ...HAAT_AUTH, [key]: "" });
      await expect(import("@/lib/env")).rejects.toThrow(
        new RegExp(`${key} is required when AUTH_PROVIDER=haat`),
      );
    }
  });

  it("haat mode rejects a short secret", async () => {
    stub({ ...BASE, ...SUPABASE, ...HAAT_AUTH, BETTER_AUTH_SECRET: "too-short" });
    await expect(import("@/lib/env")).rejects.toThrow(/at least 32 characters/);
  });

  it("haat mode in production requires the Resend key (confirmation and sign-in emails)", async () => {
    stub({ ...BASE, ...SUPABASE, ...HAAT_AUTH, NODE_ENV: "production" });
    await expect(import("@/lib/env")).rejects.toThrow(
      /RESEND_API_KEY is required when AUTH_PROVIDER=haat in production/,
    );
    vi.resetModules();
    stub({ ...BASE, ...SUPABASE, ...HAAT_AUTH, NODE_ENV: "production", RESEND_API_KEY: "" });
    await expect(import("@/lib/env")).rejects.toThrow(/RESEND_API_KEY is required/);
    vi.resetModules();
    stub({ ...BASE, ...SUPABASE, ...HAAT_AUTH, NODE_ENV: "production", RESEND_API_KEY: "re_x" });
    const { env } = await import("@/lib/env");
    expect(env.RESEND_API_KEY).toBe("re_x");
  });

  it("does not need the Resend key outside production, or in supabase mode", async () => {
    stub({ ...BASE, ...SUPABASE, ...HAAT_AUTH });
    expect((await import("@/lib/env")).env.RESEND_API_KEY).toBeUndefined();
    vi.resetModules();
    stub({ ...BASE, ...SUPABASE, NODE_ENV: "production" });
    expect((await import("@/lib/env")).env.AUTH_PROVIDER).toBe("supabase");
  });

  it("does not need the haat values in supabase mode", async () => {
    stub({ ...BASE, ...SUPABASE });
    const { env } = await import("@/lib/env");
    expect(env.BETTER_AUTH_SECRET).toBeUndefined();
  });
});
