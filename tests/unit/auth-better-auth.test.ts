// @vitest-environment node
// Builds the real Better Auth configuration against a stub database: proves
// the Drizzle auth_* schema matches what Better Auth writes (its own schema
// check, which otherwise fails every auth request at runtime) and that the
// Server-Action-only endpoints are closed over HTTP. No connection is made.

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  env: { AUTH_PROVIDER: "supabase", NEXT_PUBLIC_APP_URL: "http://localhost:3000" },
}));
vi.mock("@/lib/email/auth-senders", () => ({
  sendConfirmEmail: vi.fn(),
  sendMagicLinkEmail: vi.fn(),
}));

const { createHaatAuth, getAuth, HTTP_DISABLED_PATHS } = await import("@/lib/auth/better-auth");

function build() {
  return createHaatAuth({
    db: {},
    appUrl: "https://haatglobal.com",
    secret: "s".repeat(48),
    google: { clientId: "client-id", clientSecret: "client-secret" },
    secureCookies: true,
    sendConfirmEmail: vi.fn(),
    sendMagicLinkEmail: vi.fn(),
    upgradeLegacyHash: vi.fn(),
  });
}

describe("Better Auth configuration (AUTH_PROVIDER=haat)", () => {
  it("matches the Drizzle auth_* schema exactly", async () => {
    const ctx = await build().$context;
    expect(ctx.explicitSchemaCheck).toBeTypeOf("function");
    await expect(Promise.resolve(ctx.explicitSchemaCheck?.())).resolves.toBeUndefined();
  });

  it("the schema check is real: a missing table fails it", async () => {
    const { betterAuth } = await import("better-auth/minimal");
    const { drizzleAdapter } = await import("better-auth/adapters/drizzle");
    const { AUTH_TABLES } = await import("@/lib/auth/better-auth");
    const { auth_rate_limits: _dropped, ...partial } = AUTH_TABLES;
    const ctx = await betterAuth({
      ...build().options,
      database: drizzleAdapter({}, { provider: "pg", schema: partial }),
    }).$context;
    await expect(Promise.resolve(ctx.explicitSchemaCheck?.())).rejects.toThrow(/auth_rate_limits/);
  });

  it("names its tables auth_* and keeps sessions revocable within 5 minutes", async () => {
    const ctx = await build().$context;
    expect(Object.values(ctx.tables).map((t) => t.modelName)).toEqual(
      expect.arrayContaining([
        "auth_users",
        "auth_sessions",
        "auth_accounts",
        "auth_verifications",
        "auth_rate_limits",
      ]),
    );
    expect(ctx.options.session?.cookieCache?.maxAge).toBeLessThanOrEqual(300);
    expect(ctx.authCookies.sessionToken.name).toBe("__Secure-haat.session_token");
    expect(ctx.rateLimit.storage).toBe("database");
    expect(ctx.rateLimit.enabled).toBe(true);
  });

  it("keeps the Server Action guards' counters: its longest window covers theirs", async () => {
    const { LONGEST_AUTH_WINDOW_SECONDS } = await import("@/lib/auth/limits");
    const ctx = await build().$context;
    // Better Auth prunes auth_rate_limits rows older than its longest window.
    const windows = [
      ctx.rateLimit.window,
      ...Object.values(ctx.rateLimit.customRules ?? {}).map((r) =>
        typeof r === "object" && r ? r.window : 0,
      ),
    ];
    expect(Math.max(...windows)).toBeGreaterThanOrEqual(LONGEST_AUTH_WINDOW_SECONDS);
    expect(LONGEST_AUTH_WINDOW_SECONDS).toBeGreaterThanOrEqual(15 * 60);
  });

  it("resends the confirmation link on a correct password; passwords cap at the shared limit", async () => {
    const { MAX_PASSWORD_LENGTH } = await import("@/lib/auth/limits");
    const ctx = await build().$context;
    expect(ctx.options.emailVerification?.sendOnSignIn).toBe(true);
    expect(ctx.password.config.maxPasswordLength).toBe(MAX_PASSWORD_LENGTH);
  });

  it("never auto-trusts Google for account linking", async () => {
    const ctx = await build().$context;
    expect(ctx.trustedProviders).toEqual([]);
    expect(ctx.trustedOrigins).toEqual(
      expect.arrayContaining(["https://haatglobal.com", "https://www.haatglobal.com"]),
    );
  });

  it("404s the endpoints only our Server Actions may drive", async () => {
    const auth = build();
    for (const path of HTTP_DISABLED_PATHS) {
      const res = await auth.handler(
        new Request(`https://haatglobal.com/api/auth${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "https://haatglobal.com" },
          body: "{}",
        }),
      );
      expect(res.status, path).toBe(404);
    }
  });

  it("refuses to build outside AUTH_PROVIDER=haat", () => {
    expect(() => getAuth()).toThrow(/AUTH_PROVIDER=haat/);
  });
});
