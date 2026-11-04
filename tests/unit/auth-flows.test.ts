// @vitest-environment node
// End-to-end Better Auth flows with haat's real configuration, on Better
// Auth's in-memory adapter (the Drizzle mapping is covered by
// auth-better-auth.test.ts). Proves the options compose: confirmation email
// → verify link → session; enumeration-safe duplicate sign-up; an imported
// bcrypt user signs in and gets re-hashed; magic link; Google never trusted.

import bcrypt from "bcryptjs";
import { memoryAdapter } from "better-auth/adapters/memory";
import { betterAuth } from "better-auth/minimal";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  env: { AUTH_PROVIDER: "supabase", NEXT_PUBLIC_APP_URL: "http://localhost:3000" },
}));
vi.mock("@/lib/email/auth-senders", () => ({
  sendConfirmEmail: vi.fn(),
  sendMagicLinkEmail: vi.fn(),
}));

const { createHaatAuth } = await import("@/lib/auth/better-auth");

const APP = "https://haatglobal.com";
const PASSWORD = "Bring-this-home-42";

function setup() {
  const store: Record<string, Record<string, unknown>[]> = {
    auth_users: [],
    auth_sessions: [],
    auth_accounts: [],
    auth_verifications: [],
    auth_rate_limits: [],
  };
  const sendConfirmEmail = vi.fn(async (_to: string, _url: string) => {});
  const sendMagicLinkEmail = vi.fn(async (_to: string, _url: string) => {});
  const upgradeLegacyHash = vi.fn(async () => {});
  const base = createHaatAuth({
    db: {},
    appUrl: APP,
    secret: "s".repeat(48),
    google: { clientId: "client-id", clientSecret: "client-secret" },
    secureCookies: true,
    sendConfirmEmail,
    sendMagicLinkEmail,
    upgradeLegacyHash,
  });
  const auth = betterAuth({ ...base.options, database: memoryAdapter(store) });
  return { auth, store, sendConfirmEmail, sendMagicLinkEmail, upgradeLegacyHash };
}

const headers = () => new Headers({ "x-real-ip": "203.0.113.7" });

async function follow(auth: { handler: (r: Request) => Promise<Response> }, url: string) {
  return auth.handler(new Request(url, { method: "GET", headers: headers() }));
}

describe("haat auth flows", () => {
  it("sign-up sends a confirmation link; no session until it is followed", async () => {
    const { auth, store, sendConfirmEmail } = setup();
    const callbackURL = `${APP}/auth/complete?next=%2Fseller%2Fsignup%2Fbusiness`;
    const res = await auth.api.signUpEmail({
      body: { email: "maker@example.com", password: PASSWORD, name: "", callbackURL },
      headers: headers(),
    });
    expect(res.token).toBeNull();
    expect(store.auth_users).toHaveLength(1);
    expect(store.auth_users[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    const credential = store.auth_accounts[0];
    expect(credential?.providerId).toBe("credential");
    expect(credential?.accountId).toBe(store.auth_users[0]?.id);

    // Unconfirmed → password sign-in refused.
    await expect(
      auth.api.signInEmail({
        body: { email: "maker@example.com", password: PASSWORD },
        headers: headers(),
      }),
    ).rejects.toMatchObject({ body: { code: "EMAIL_NOT_VERIFIED" } });

    const [to, link] = sendConfirmEmail.mock.calls[0] ?? [];
    expect(to).toBe("maker@example.com");
    expect(link).toContain(`${APP}/api/auth/verify-email?token=`);

    const verified = await follow(auth, String(link));
    expect(verified.status).toBe(302);
    expect(verified.headers.get("location")).toBe(callbackURL);
    expect(verified.headers.get("set-cookie")).toContain("__Secure-haat.session_token=");
    expect(store.auth_users[0]?.emailVerified).toBe(true);
  });

  it("a duplicate sign-up returns a user that was never written", async () => {
    const { auth, store } = setup();
    const body = { email: "dup@example.com", password: PASSWORD, name: "A" };
    await auth.api.signUpEmail({ body, headers: headers() });
    const again = await auth.api.signUpEmail({ body, headers: headers() });
    expect(store.auth_users).toHaveLength(1);
    expect(store.auth_users.some((u) => u.id === again.user.id)).toBe(false);
  });

  it("an imported bcrypt user signs in, and the hash is queued for upgrade", async () => {
    const { auth, store, upgradeLegacyHash } = setup();
    const id = "8a5c2c0e-7f3e-4f6b-9a51-2f0d1c6b9e11";
    const legacyHash = await bcrypt.hash(PASSWORD, 4);
    const now = new Date();
    store.auth_users.push({
      id,
      email: "imported@example.com",
      name: "Asha",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    store.auth_accounts.push({
      id: "1b0c9b9e-4f8e-4d7a-8a43-1c2d3e4f5a6b",
      userId: id,
      providerId: "credential",
      accountId: id,
      password: legacyHash,
      createdAt: now,
      updatedAt: now,
    });

    const signedIn = await auth.api.signInEmail({
      body: { email: "imported@example.com", password: PASSWORD },
      headers: headers(),
    });
    expect(signedIn.user.id).toBe(id);
    expect(upgradeLegacyHash).toHaveBeenCalledWith({ legacyHash, password: PASSWORD });

    await expect(
      auth.api.signInEmail({
        body: { email: "imported@example.com", password: "Wrong-password-1" },
        headers: headers(),
      }),
    ).rejects.toMatchObject({ body: { code: "INVALID_EMAIL_OR_PASSWORD" } });
  });

  it("magic link: emailed once, signs in on first use, then is spent", async () => {
    const { auth, store, sendMagicLinkEmail } = setup();
    const callbackURL = `${APP}/auth/complete`;
    await auth.api.signInMagicLink({
      body: { email: "new@example.com", callbackURL },
      headers: headers(),
    });
    // Only a hash of the token is stored.
    const [, url] = sendMagicLinkEmail.mock.calls[0] ?? [];
    const token = new URL(String(url)).searchParams.get("token") ?? "";
    expect(JSON.stringify(store.auth_verifications)).not.toContain(token);

    const first = await follow(auth, String(url));
    expect(first.status).toBe(302);
    expect(first.headers.get("location")).toBe(callbackURL);
    expect(first.headers.get("set-cookie")).toContain("__Secure-haat.session_token=");
    expect(store.auth_users[0]?.emailVerified).toBe(true);

    const second = await follow(auth, String(url));
    expect(second.headers.get("location")).toContain("error=INVALID_TOKEN");
  });

  it("magic link to an unconfirmed account verifies it (uuid-keyed reservation works)", async () => {
    const { auth, store, sendMagicLinkEmail } = setup();
    await auth.api.signUpEmail({
      body: { email: "pending@example.com", password: PASSWORD, name: "" },
      headers: headers(),
    });
    await auth.api.signInMagicLink({
      body: { email: "pending@example.com", callbackURL: `${APP}/auth/complete` },
      headers: headers(),
    });
    const [, url] = sendMagicLinkEmail.mock.calls[0] ?? [];
    const res = await follow(auth, String(url));
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`${APP}/auth/complete`);
    expect(store.auth_users[0]?.emailVerified).toBe(true);
  });

  it("Google is not a trusted provider, so linking needs Google's verified email", async () => {
    const { auth } = setup();
    const ctx = await auth.$context;
    expect(ctx.trustedProviders).not.toContain("google");
    expect(ctx.options.account?.accountLinking?.enabled).toBe(true);
  });
});
