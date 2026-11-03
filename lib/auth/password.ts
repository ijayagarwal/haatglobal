/**
 * Password verification for Better Auth (AUTH_PROVIDER=haat, ADR-014).
 *
 * Users imported from Supabase keep their bcrypt hashes ($2a$ / $2b$ / $2y$),
 * so nobody has to reset a password at cutover. New and changed passwords
 * use Better Auth's default (scrypt, "salt:key" hex). verify accepts both.
 *
 * When a bcrypt hash matches, `onLegacyMatch` re-hashes the password to the
 * default format. It is best-effort: it runs after the match is known, its
 * failure is swallowed, and the sign-in result never depends on it.
 *
 * Pure apart from the injected callback — unit-tested without a database.
 */

import bcrypt from "bcryptjs";
import { hashPassword as hashDefault, verifyPassword as verifyDefault } from "better-auth/crypto";

const BCRYPT_HASH = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

/** Is this one of the imported Supabase bcrypt hashes? */
export function isBcryptHash(hash: string): boolean {
  return BCRYPT_HASH.test(hash);
}

/** Better Auth's default hash — what every new password is stored as. */
export function hashPassword(password: string): Promise<string> {
  return hashDefault(password);
}

export type LegacyMatch = { legacyHash: string; password: string };

export function createPasswordVerifier(
  onLegacyMatch?: (match: LegacyMatch) => Promise<void>,
): (data: { hash: string; password: string }) => Promise<boolean> {
  return async ({ hash, password }) => {
    if (isBcryptHash(hash)) {
      const ok = await bcrypt.compare(password, hash);
      if (ok && onLegacyMatch) {
        try {
          await onLegacyMatch({ legacyHash: hash, password });
        } catch {
          // Upgrade is opportunistic; the next sign-in tries again.
        }
      }
      return ok;
    }
    try {
      return await verifyDefault({ hash, password });
    } catch {
      // Malformed stored value (not bcrypt, not "salt:key"). Better Auth's
      // default would throw a 500; a wrong-password answer is the safe one.
      return false;
    }
  };
}
