// @vitest-environment node
// Node env: bcryptjs and Better Auth's scrypt run on node:crypto.

import bcrypt from "bcryptjs";
import { describe, expect, it, vi } from "vitest";
import { createPasswordVerifier, hashPassword, isBcryptHash } from "@/lib/auth/password";

const PASSWORD = "Bring-this-home-42";

describe("isBcryptHash", () => {
  it("recognises the three bcrypt prefixes Supabase can produce", async () => {
    const hash = await bcrypt.hash(PASSWORD, 4);
    expect(isBcryptHash(hash)).toBe(true);
    for (const prefix of ["$2a$", "$2b$", "$2y$"]) {
      expect(isBcryptHash(prefix + hash.slice(4))).toBe(true);
    }
  });

  it("does not mistake Better Auth's scrypt format for bcrypt", async () => {
    expect(isBcryptHash(await hashPassword(PASSWORD))).toBe(false);
    expect(isBcryptHash("")).toBe(false);
  });
});

describe("createPasswordVerifier", () => {
  it("accepts the right password for an imported bcrypt hash and rejects a wrong one", async () => {
    const hash = await bcrypt.hash(PASSWORD, 4);
    const verify = createPasswordVerifier();
    expect(await verify({ hash, password: PASSWORD })).toBe(true);
    expect(await verify({ hash, password: "wrong-password-1A" })).toBe(false);
  });

  it("verifies a $2y$ hash (PHP-style prefix, same algorithm)", async () => {
    const hash = (await bcrypt.hash(PASSWORD, 4)).replace(/^\$2[ab]\$/, "$2y$");
    expect(await createPasswordVerifier()({ hash, password: PASSWORD })).toBe(true);
  });

  it("verifies Better Auth's default hash format", async () => {
    const hash = await hashPassword(PASSWORD);
    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]+$/);
    const verify = createPasswordVerifier();
    expect(await verify({ hash, password: PASSWORD })).toBe(true);
    expect(await verify({ hash, password: "wrong-password-1A" })).toBe(false);
  });

  it("re-hashes after a bcrypt match, and only then", async () => {
    const hash = await bcrypt.hash(PASSWORD, 4);
    const onLegacyMatch = vi.fn(async () => {});
    const verify = createPasswordVerifier(onLegacyMatch);

    await verify({ hash, password: "wrong-password-1A" });
    expect(onLegacyMatch).not.toHaveBeenCalled();

    await verify({ hash, password: PASSWORD });
    expect(onLegacyMatch).toHaveBeenCalledWith({ legacyHash: hash, password: PASSWORD });

    onLegacyMatch.mockClear();
    await verify({ hash: await hashPassword(PASSWORD), password: PASSWORD });
    expect(onLegacyMatch).not.toHaveBeenCalled();
  });

  it("never lets a failed re-hash block the sign-in", async () => {
    const hash = await bcrypt.hash(PASSWORD, 4);
    const verify = createPasswordVerifier(async () => {
      throw new Error("database unavailable");
    });
    expect(await verify({ hash, password: PASSWORD })).toBe(true);
  });

  it("treats a malformed stored hash as a wrong password, not a crash", async () => {
    const verify = createPasswordVerifier();
    expect(await verify({ hash: "not-a-hash", password: PASSWORD })).toBe(false);
  });
});
