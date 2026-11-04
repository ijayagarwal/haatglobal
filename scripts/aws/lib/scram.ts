/**
 * SCRAM-SHA-256 password verifier, the form Postgres stores in pg_authid
 * (RFC 5802 / RFC 7677).
 *
 * prepare-target sends `ALTER ROLE … PASSWORD 'SCRAM-SHA-256$…'` instead of
 * the plain password, so the password never appears in statement text that
 * the server could log. Postgres recognises the prefix and stores the
 * verifier as is.
 */

import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";

const DEFAULT_ITERATIONS = 4096;

/**
 * Only printable ASCII: SASLprep maps nothing in that range, so the client
 * and the verifier agree without a normaliser.
 */
export function assertScramSafePassword(password: string): void {
  if (password.length < 16)
    throw new Error("The haat_app password must be at least 16 characters.");
  if (!/^[\x21-\x7e]+$/.test(password)) {
    throw new Error("The haat_app password must be printable ASCII without spaces.");
  }
}

export type ScramKeys = { salt: Buffer; iterations: number; storedKey: Buffer; serverKey: Buffer };

export function scramKeys(
  password: string,
  salt: Buffer = randomBytes(16),
  iterations = DEFAULT_ITERATIONS,
): ScramKeys & { clientKey: Buffer } {
  const salted = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return { salt, iterations, clientKey, storedKey, serverKey };
}

export function scramSha256Verifier(
  password: string,
  salt?: Buffer,
  iterations = DEFAULT_ITERATIONS,
): string {
  assertScramSafePassword(password);
  const k = scramKeys(password, salt, iterations);
  return `SCRAM-SHA-256$${k.iterations}:${k.salt.toString("base64")}$${k.storedKey.toString("base64")}:${k.serverKey.toString("base64")}`;
}
