/**
 * Pure invite-code redemption decisions — Plan P6.C077.
 *
 * The Server Action loads the row + delegates the eligibility
 * call here. Splitting the pure decision lets the boundary
 * tests pin every (disabled, expired, exhausted, scope-mismatch)
 * combination without touching the DB.
 */

export type RedeemableInviteCode = {
  scope: "buyer" | "seller";
  maxUses: number;
  usesCount: number;
  expiresAt: Date | null;
  disabled: boolean;
};

export type RedemptionDecision =
  | { ok: true }
  | {
      ok: false;
      reason: "disabled" | "expired" | "exhausted" | "scope_mismatch";
    };

/**
 * Returns whether the invite code is currently redeemable for
 * the requested scope. Caller is responsible for the DB write
 * that increments `usesCount`.
 *
 * Rules (in evaluation order):
 *   1. disabled === true → reason `disabled`
 *   2. expiresAt past `now` → reason `expired`
 *   3. usesCount >= maxUses → reason `exhausted`
 *   4. scope !== expectedScope → reason `scope_mismatch`
 */
export function decideRedeem(
  code: RedeemableInviteCode,
  expectedScope: "buyer" | "seller",
  now: Date = new Date(),
): RedemptionDecision {
  if (code.disabled) return { ok: false, reason: "disabled" };
  if (code.expiresAt !== null && code.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, reason: "expired" };
  }
  if (code.usesCount >= code.maxUses) {
    return { ok: false, reason: "exhausted" };
  }
  if (code.scope !== expectedScope) return { ok: false, reason: "scope_mismatch" };
  return { ok: true };
}

/**
 * Generate a fresh code: 8 uppercase alphanumerics. No similar-
 * looking glyphs (0/O, 1/I) so a buyer typing it from a flyer
 * doesn't get bounced.
 */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function mintCodeString(rand: () => number = Math.random, length = 8): string {
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  }
  return out;
}
