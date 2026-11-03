// @vitest-environment node
// The haat-mode wrappers in lib/auth/haat.ts, driven against haat's real
// Better Auth configuration on the in-memory adapter: password sign-in
// results, setting a password (authoritative session read, other sessions
// revoked) and sign out everywhere.

import { memoryAdapter } from "better-auth/adapters/memory";
import { betterAuth } from "better-auth/minimal";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import type { HaatAuth } from "@/lib/auth/better-auth";

const APP = "https://haatglobal.com";
const PASSWORD = "Bring-this-home-42";
const NEW_PASSWORD = "Indigo-throw-2026";

const state = vi.hoisted(() => ({
  headers: new Headers(),
  auth: null as unknown,
}));

vi.mock("next/headers", () => ({ headers: async () => state.headers }));
vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/env", () => ({
  env: { AUTH_PROVIDER: "haat", NEXT_PUBLIC_APP_URL: "https://haatglobal.com" },
}));
vi.mock("@/lib/email/auth-senders", () => ({
  sendConfirmEmail: vi.fn(),
  sendMagicLinkEmail: vi.fn(),
}));
vi.mock("@/lib/auth/better-auth", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/auth/better-auth")>()),
  getAuth: () => state.auth,
}));

const { createHaatAuth } = await import("@/lib/auth/better-auth");
const { haatSessionUser, haatSetPassword, haatSignInWithPassword, haatSignOutEverywhere } =
  await import("@/lib/auth/haat");

type Row = Record<string, unknown>;
let store: Record<string, Row[]>;
let auth: HaatAuth;
let sendConfirmEmail: Mock<(to: string, url: string) => Promise<void>>;

beforeEach(() => {
  store = {
    auth_users: [],
    auth_sessions: [],
    auth_accounts: [],
    auth_verifications: [],
    auth_rate_limits: [],
  };
  sendConfirmEmail = vi.fn(async (_to: string, _url: string) => {});
  const base = createHaatAuth({
    db: {},
    appUrl: APP,
    secret: "s".repeat(48),
    google: { clientId: "client-id", clientSecret: "client-secret" },
    secureCookies: true,
    sendConfirmEmail,
    sendMagicLinkEmail: vi.fn(async () => {}),
    upgradeLegacyHash: vi.fn(async () => {}),
  });
  auth = betterAuth({ ...base.options, database: memoryAdapter(store) }) as unknown as HaatAuth;
  state.auth = auth;
  state.headers = new Headers({ "x-real-ip": "203.0.113.7" });
});

/** A confirmed account with a password. Returns its id. */
async function confirmedUser(email = "asha@example.com"): Promise<string> {
  await auth.api.signUpEmail({
    body: { email, password: PASSWORD, name: "Asha" },
    headers: new Headers(),
  });
  const row = store.auth_users.find((u) => u.email === email);
  if (!row) throw new Error("sign-up wrote no user");
  row.emailVerified = true;
  return String(row.id);
}

/** Sign in as a separate browser; returns its Cookie header. */
async function browser(email = "asha@example.com", password = PASSWORD): Promise<string> {
  const { headers } = await auth.api.signInEmail({
    body: { email, password },
    headers: new Headers(),
    returnHeaders: true,
  });
  return headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}

function credentialPassword(userId: string): unknown {
  return store.auth_accounts.find((a) => a.userId === userId && a.providerId === "credential")
    ?.password;
}

describe("haatSignInWithPassword", () => {
  it("signs a confirmed user in", async () => {
    const id = await confirmedUser();
    const result = await haatSignInWithPassword("asha@example.com", PASSWORD);
    expect(result).toMatchObject({ kind: "signed-in", user: { id } });
  });

  it("unknown email and wrong password are both just invalid, and mail nothing", async () => {
    await confirmedUser();
    sendConfirmEmail.mockClear();
    expect(await haatSignInWithPassword("asha@example.com", "Wrong-password-1")).toEqual({
      kind: "invalid",
    });
    expect(await haatSignInWithPassword("nobody@example.com", PASSWORD)).toEqual({
      kind: "invalid",
    });
    expect(sendConfirmEmail).not.toHaveBeenCalled();
  });

  it("an unconfirmed account with the right password gets a fresh link, keeping its password", async () => {
    await auth.api.signUpEmail({
      body: { email: "pending@example.com", password: PASSWORD, name: "" },
      headers: new Headers(),
    });
    sendConfirmEmail.mockClear();

    expect(await haatSignInWithPassword("pending@example.com", "Wrong-password-1")).toEqual({
      kind: "invalid",
    });
    expect(sendConfirmEmail).not.toHaveBeenCalled();

    const result = await haatSignInWithPassword("pending@example.com", PASSWORD, "/seller");
    expect(result).toEqual({ kind: "unconfirmed" });
    const [to, link] = sendConfirmEmail.mock.calls[0] ?? [];
    expect(to).toBe("pending@example.com");
    expect(String(link)).toContain(`${APP}/api/auth/verify-email?token=`);
    expect(new URL(String(link)).searchParams.get("callbackURL")).toBe(
      `${APP}/auth/complete?next=%2Fseller`,
    );

    // Following it confirms the account and the password still works.
    const verified = await auth.handler(new Request(String(link), { method: "GET" }));
    expect(verified.status).toBe(302);
    expect(await haatSignInWithPassword("pending@example.com", PASSWORD)).toMatchObject({
      kind: "signed-in",
    });
  });
});

describe("haatSetPassword", () => {
  it("sets the password, revokes every other session and keeps this one", async () => {
    const id = await confirmedUser();
    const mine = await browser();
    await browser(); // a second device
    await browser(); // a third
    expect(store.auth_sessions).toHaveLength(3);
    const myToken = store.auth_sessions[0]?.token;

    state.headers = new Headers({ cookie: mine });
    expect(await haatSetPassword(id, NEW_PASSWORD)).toBe(true);

    expect(store.auth_sessions.map((s) => s.token)).toEqual([myToken]);
    expect(await haatSignInWithPassword("asha@example.com", PASSWORD)).toEqual({
      kind: "invalid",
    });
    expect(await haatSignInWithPassword("asha@example.com", NEW_PASSWORD)).toMatchObject({
      kind: "signed-in",
    });
  });

  it("a revoked session the cookie cache still vouches for cannot set a password", async () => {
    const id = await confirmedUser();
    const stolen = await browser();
    const before = credentialPassword(id);
    // Sign out everywhere from another device: every session row is gone.
    store.auth_sessions.splice(0);

    state.headers = new Headers({ cookie: stolen });
    // The ≤5-minute cookie cache still reads as signed in...
    expect(await haatSessionUser()).toMatchObject({ id });
    // ...but setting a password checks the database.
    expect(await haatSetPassword(id, NEW_PASSWORD)).toBe(false);
    expect(credentialPassword(id)).toBe(before);
  });

  it("refuses to set another user's password", async () => {
    await confirmedUser();
    const other = await confirmedUser("ravi@example.com");
    state.headers = new Headers({ cookie: await browser() });
    const before = credentialPassword(other);
    expect(await haatSetPassword(other, NEW_PASSWORD)).toBe(false);
    expect(credentialPassword(other)).toBe(before);
  });

  it("creates the credential account for a user who never had a password", async () => {
    const id = await confirmedUser();
    state.headers = new Headers({ cookie: await browser() });
    // As if they had only ever used Google or a magic link.
    const i = store.auth_accounts.findIndex((a) => a.providerId === "credential");
    store.auth_accounts.splice(i, 1);

    expect(await haatSetPassword(id, NEW_PASSWORD)).toBe(true);
    expect(store.auth_accounts.find((a) => a.providerId === "credential")).toMatchObject({
      userId: id,
      accountId: id,
    });
    expect(await haatSignInWithPassword("asha@example.com", NEW_PASSWORD)).toMatchObject({
      kind: "signed-in",
    });
  });
});

describe("haatSignOutEverywhere", () => {
  it("deletes every session of the user", async () => {
    await confirmedUser();
    const mine = await browser();
    await browser();
    await confirmedUser("ravi@example.com");
    await browser("ravi@example.com");
    expect(store.auth_sessions).toHaveLength(3);

    state.headers = new Headers({ cookie: mine });
    expect(await haatSignOutEverywhere()).toBe(true);
    // Only the other user's session is left.
    expect(store.auth_sessions).toHaveLength(1);
  });

  it("reports false, not success, when this browser's session is already gone", async () => {
    await confirmedUser();
    const mine = await browser();
    store.auth_sessions.splice(0);
    state.headers = new Headers({ cookie: mine });
    expect(await haatSignOutEverywhere()).toBe(false);
  });
});
