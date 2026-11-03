// @vitest-environment node
// The auth Server Action guard: in-memory first (both modes), plus the
// database counter in haat mode — which must fail open, never shut sign-in.
// Keyed on headers a client cannot forge, plus a per-email budget in haat
// mode.

import { createHash } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  provider: "supabase" as "supabase" | "haat",
  rows: [] as Array<{ count: number; lastRequest: number }>,
  fail: false,
  inserts: 0,
  keys: [] as string[],
  headers: new Headers(),
}));

vi.mock("next/headers", () => ({
  headers: async () => state.headers,
}));
vi.mock("@/lib/env", () => ({
  env: new Proxy({}, { get: (_t, key) => (key === "AUTH_PROVIDER" ? state.provider : undefined) }),
}));
vi.mock("@/lib/observability/capture", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/db/client", () => {
  // insert().values().onConflictDoUpdate() chain; returning() settles it.
  const chain = {
    insert: () => {
      state.inserts += 1;
      return chain;
    },
    values: (v: { key: string }) => {
      state.keys.push(v.key);
      return chain;
    },
    onConflictDoUpdate: () => chain,
    returning: () =>
      state.fail ? Promise.reject(new Error("db down")) : Promise.resolve(state.rows),
  };
  return { db: chain };
});

const { authClientIp, durableHitQuery, guardAuthEmailRateLimit, guardAuthRateLimit } = await import(
  "@/lib/auth/rate-guard"
);
const { AUTH_EMAIL_RATE_LIMITS } = await import("@/lib/auth/limits");
const { _resetRateLimitForTests } = await import("@/lib/security/rate-limit");

beforeEach(() => {
  _resetRateLimitForTests();
  state.provider = "supabase";
  state.rows = [];
  state.fail = false;
  state.inserts = 0;
  state.keys = [];
  state.headers = new Headers({ "x-real-ip": "203.0.113.7" });
});

describe("guardAuthRateLimit", () => {
  it("supabase mode: in-memory only — 5 attempts, then the brand-voice hold", async () => {
    for (let i = 0; i < 5; i++) expect(await guardAuthRateLimit("auth:login")).toBeNull();
    const sixth = await guardAuthRateLimit("auth:login");
    expect(sixth?.ok).toBe(false);
    expect(sixth?.message).toMatch(
      /^Hold for \d+ seconds — too many attempts from this address\.$/,
    );
    expect(state.inserts).toBe(0);
  });

  it("haat mode: the database counter can refuse even when this instance's memory allows", async () => {
    state.provider = "haat";
    state.rows = [{ count: 6, lastRequest: Date.now() - 60_000 }];
    const verdict = await guardAuthRateLimit("auth:login");
    expect(verdict?.ok).toBe(false);
    expect(verdict?.message).toMatch(/Hold for (23\d|240) seconds/);
    expect(state.inserts).toBe(1);
  });

  it("haat mode: within the budget passes", async () => {
    state.provider = "haat";
    state.rows = [{ count: 5, lastRequest: Date.now() }];
    expect(await guardAuthRateLimit("auth:login")).toBeNull();
  });

  it("haat mode: a database failure fails open", async () => {
    state.provider = "haat";
    state.fail = true;
    expect(await guardAuthRateLimit("auth:login")).toBeNull();
  });
});

describe("authClientIp", () => {
  it("trusts Vercel's x-real-ip, then the first x-forwarded-for hop", () => {
    expect(authClientIp(new Headers({ "x-real-ip": " 203.0.113.7 " }))).toBe("203.0.113.7");
    expect(authClientIp(new Headers({ "x-forwarded-for": "198.51.100.2, 10.0.0.1" }))).toBe(
      "198.51.100.2",
    );
    expect(authClientIp(new Headers())).toBe("unknown");
  });

  it("never reads CF-Connecting-IP, which any client can send", () => {
    expect(
      authClientIp(new Headers({ "cf-connecting-ip": "1.2.3.4", "x-real-ip": "203.0.113.7" })),
    ).toBe("203.0.113.7");
    expect(authClientIp(new Headers({ "cf-connecting-ip": "1.2.3.4" }))).toBe("unknown");
  });

  it("a rotating CF-Connecting-IP still hits the same bucket", async () => {
    for (let i = 0; i < 5; i++) {
      state.headers = new Headers({ "x-real-ip": "203.0.113.7", "cf-connecting-ip": `1.2.3.${i}` });
      expect(await guardAuthRateLimit("auth:login")).toBeNull();
    }
    state.headers = new Headers({ "x-real-ip": "203.0.113.7", "cf-connecting-ip": "1.2.3.99" });
    expect((await guardAuthRateLimit("auth:login"))?.ok).toBe(false);
  });
});

describe("guardAuthEmailRateLimit", () => {
  const email = "asha@example.com";
  const digest = createHash("sha256").update(email).digest("hex");

  it("is a no-op in supabase mode (Supabase throttles per account itself)", async () => {
    for (let i = 0; i < 10; i++) {
      expect(
        await guardAuthEmailRateLimit("auth:magic_link", email, AUTH_EMAIL_RATE_LIMITS.magicLink),
      ).toBeNull();
    }
    expect(state.inserts).toBe(0);
  });

  it("haat mode: caps one address across every IP, keyed by a hash of the address", async () => {
    state.provider = "haat";
    const rule = AUTH_EMAIL_RATE_LIMITS.magicLink;
    for (let i = 0; i < rule.limit; i++) {
      state.headers = new Headers({ "x-real-ip": `198.51.100.${i}` });
      expect(await guardAuthEmailRateLimit("auth:magic_link", email, rule)).toBeNull();
    }
    // Case and spaces do not make a new bucket.
    const over = await guardAuthEmailRateLimit("auth:magic_link", " ASHA@example.com ", rule);
    expect(over?.ok).toBe(false);
    expect(state.keys[0]).toBe(`app:auth:magic_link:email:${digest}`);
    expect(state.keys.join(" ")).not.toContain("asha");
  });

  it("haat mode: the database counter refuses a run spread over many instances", async () => {
    state.provider = "haat";
    state.rows = [{ count: AUTH_EMAIL_RATE_LIMITS.login.limit + 1, lastRequest: Date.now() }];
    const verdict = await guardAuthEmailRateLimit(
      "auth:login",
      email,
      AUTH_EMAIL_RATE_LIMITS.login,
    );
    expect(verdict?.ok).toBe(false);
    expect(verdict?.message).toMatch(/Hold for (89\d|900) seconds/);
  });
});

describe("durableHitQuery", () => {
  it("is one atomic upsert that resets an expired window", () => {
    const query = durableHitQuery(
      drizzle.mock({ casing: "snake_case" }),
      "app:auth:login:203.0.113.7",
      1_000_000,
      300_000,
    ).toSQL();
    expect(query.sql).toMatch(/^insert into "auth_rate_limits"/);
    expect(query.sql).toMatch(/on conflict \("key"\) do update set/);
    expect(query.sql).toMatch(
      /"count" = case when "auth_rate_limits"\."last_request" <= \$\d+ then 1 else "auth_rate_limits"\."count" \+ 1 end/,
    );
    expect(query.sql).toMatch(/returning "count", "last_request"/);
    expect(query.params).toEqual(expect.arrayContaining(["app:auth:login:203.0.113.7", 700_000]));
  });
});
