// @vitest-environment node
// The real proxy.ts with MAINTENANCE_MODE switched on and off, plus its
// matcher: every write path (pages/Server Actions, webhooks, cron, auth) must
// reach the proxy so the maintenance gate can hold it.

import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bypassDigest, MAINTENANCE_BYPASS_COOKIE } from "@/lib/maintenance/rules";

const TOKEN = "0123456789abcdef0123456789abcdef";
const SITE = "https://haatglobal.com";

// AUTH_PROVIDER=haat so the "off" path never calls Supabase from a test.
const BASE = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://user:pass@localhost:5432/db",
  ANTHROPIC_API_KEY: "sk-ant-test",
  NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
  AUTH_PROVIDER: "haat",
  BETTER_AUTH_SECRET: "x".repeat(48),
  GOOGLE_CLIENT_ID: "google-client-id",
  GOOGLE_CLIENT_SECRET: "google-client-secret",
};

const KEYS = [...Object.keys(BASE), "MAINTENANCE_MODE", "MAINTENANCE_BYPASS_TOKEN"];

async function loadProxy(vars: Record<string, string>) {
  for (const k of KEYS) vi.stubEnv(k, undefined);
  for (const [k, v] of Object.entries({ ...BASE, ...vars })) vi.stubEnv(k, v);
  return import("@/proxy");
}

function req(
  path: string,
  init: { method?: string; cookie?: string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", init.cookie);
  return new NextRequest(new URL(path, SITE), { method: init.method ?? "GET", headers });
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

describe("proxy matcher covers every write path", () => {
  it.each([
    "/",
    "/checkout",
    "/seller/listings/new",
    "/api/v1/webhooks/razorpay",
    "/api/v1/webhooks/razorpayx",
    "/api/v1/webhooks/stripe",
    "/api/v1/webhooks/paypal",
    "/api/v1/webhooks/logistics/dhl",
    "/api/v1/cron/daily",
    "/api/v1/cron/escrow-release",
    "/api/v1/cron/payouts-batch",
    "/api/v1/me/delete-request",
    "/api/auth/sign-in/email",
    "/api/auth/callback/google",
    "/auth/callback",
    "/auth/complete",
    "/api/v1/health",
  ])("matches %s", async (url) => {
    const { config } = await loadProxy({});
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
  });

  it.each([
    "/_next/static/chunks/main.js",
    "/favicon.ico",
    "/robots.txt",
  ])("skips static %s", async (url) => {
    const { config } = await loadProxy({});
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});

describe("proxy with MAINTENANCE_MODE on", () => {
  it("holds a page with the 503 page", async () => {
    const { proxy } = await loadProxy({ MAINTENANCE_MODE: "1" });
    const res = await proxy(req("/"));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("1800");
    expect(res.headers.get("content-type")).toContain("text/html");
  });

  it("checks maintenance before the category redirect", async () => {
    const { proxy } = await loadProxy({ MAINTENANCE_MODE: "1" });
    const res = await proxy(req("/c/not-a-live-category"));
    expect(res.status).toBe(503);
  });

  it.each([
    "/api/v1/webhooks/razorpay",
    "/api/v1/cron/daily",
    "/api/auth/sign-in/email",
  ])("holds POST %s with a JSON 503", async (path) => {
    const { proxy } = await loadProxy({ MAINTENANCE_MODE: "1" });
    const res = await proxy(req(path, { method: "POST" }));
    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("set-cookie")).toBeNull();
  });

  it("lets the health check through", async () => {
    const { proxy } = await loadProxy({ MAINTENANCE_MODE: "1" });
    const res = await proxy(req("/api/v1/health"));
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
  });

  it("swaps a correct ?maintenance_bypass for a cookie, then lets that cookie through", async () => {
    const { proxy } = await loadProxy({
      MAINTENANCE_MODE: "true",
      MAINTENANCE_BYPASS_TOKEN: TOKEN,
    });
    const granted = await proxy(req(`/account?maintenance_bypass=${TOKEN}`));
    expect(granted.status).toBe(307);
    expect(granted.headers.get("location")).toBe(`${SITE}/account`);
    const cookie = await bypassDigest(TOKEN);
    expect(granted.headers.get("set-cookie")).toContain(`${MAINTENANCE_BYPASS_COOKIE}=${cookie}`);
    // NODE_ENV=test → not Secure; production sets it.
    expect(granted.headers.get("set-cookie")).not.toMatch(/Secure/i);

    const through = await proxy(
      req("/account", { cookie: `${MAINTENANCE_BYPASS_COOKIE}=${cookie}` }),
    );
    expect(through.status).toBe(200);
    expect(through.headers.get("x-middleware-next")).toBe("1");
  });

  it("still holds a wrong token or a forged cookie", async () => {
    const { proxy } = await loadProxy({
      MAINTENANCE_MODE: "1",
      MAINTENANCE_BYPASS_TOKEN: TOKEN,
    });
    expect((await proxy(req(`/?maintenance_bypass=${TOKEN}0`))).status).toBe(503);
    expect(
      (await proxy(req("/", { cookie: `${MAINTENANCE_BYPASS_COOKIE}=${TOKEN}` }))).status,
    ).toBe(503);
  });
});

describe("proxy with MAINTENANCE_MODE off", () => {
  it("behaves as before: passes through and sets the country cookie", async () => {
    const { proxy } = await loadProxy({});
    const res = await proxy(
      req("/api/v1/webhooks/razorpay", {
        method: "POST",
        headers: { "x-vercel-ip-country": "gb" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.cookies.get("haat_country")?.value).toBe("GB");
  });

  it("ignores ?maintenance_bypass entirely", async () => {
    const { proxy } = await loadProxy({ MAINTENANCE_BYPASS_TOKEN: TOKEN });
    const res = await proxy(req(`/?maintenance_bypass=${TOKEN}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie") ?? "").not.toContain(MAINTENANCE_BYPASS_COOKIE);
  });

  it("still redirects a not-yet-live category", async () => {
    const { proxy } = await loadProxy({});
    const res = await proxy(req("/c/not-a-live-category"));
    expect(res.status).toBe(307);
  });
});
