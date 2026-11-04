/**
 * AuthUser — the signed-in identity, independent of the auth provider.
 *
 * getUser() returns this in both modes (AUTH_PROVIDER=supabase | haat), so
 * the rest of the app never sees a Supabase or Better Auth type. Pure: no
 * SDK is imported at runtime, which keeps it safe to unit-test and safe to
 * load in a Supabase-free deployment.
 *
 *   id     — the auth uid; equals public.users.id.
 *   email  — lowercased by both providers; null only for odd legacy rows.
 *   name   — what the provider knows (signup form, Google profile).
 *   intent — "seller" when the account was opened from the seller signup;
 *            drives the seller-resume redirect after confirmation.
 */

import type { User as SupabaseUser } from "@supabase/supabase-js";

export type AuthUser = {
  id: string;
  email: string | null;
  name?: string;
  intent?: string;
};

/**
 * From a Supabase auth user. Reads user_metadata exactly the way the code
 * did before this type existed (`name`, else `full_name` — Google's key; an
 * `intent` string), so Supabase mode behaves the same.
 */
export function authUserFromSupabase(user: SupabaseUser): AuthUser {
  const meta = user.user_metadata as Record<string, unknown> | undefined;
  const name =
    (meta?.name as string | undefined) ?? (meta?.full_name as string | undefined) ?? undefined;
  const intent = typeof meta?.intent === "string" ? meta.intent : undefined;
  return {
    id: user.id,
    email: user.email ?? null,
    ...(name !== undefined && name !== null ? { name } : {}),
    ...(intent ? { intent } : {}),
  };
}

/** The slice of a Better Auth user row the mapping reads. */
export type BetterAuthUserLike = {
  id: string;
  email: string;
  name?: string | null;
  intent?: string | null;
};

/**
 * From a Better Auth user. Better Auth requires a name and stores "" when it
 * has none (magic link, seller signup) — that maps to "no name", so the
 * profile row gets NULL rather than an empty string.
 */
export function authUserFromBetterAuth(user: BetterAuthUserLike): AuthUser {
  return {
    id: user.id,
    email: user.email || null,
    ...(user.name ? { name: user.name } : {}),
    ...(user.intent ? { intent: user.intent } : {}),
  };
}
