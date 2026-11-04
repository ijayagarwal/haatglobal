/**
 * Supabase connection values, checked at the point of use.
 *
 * lib/env makes the Supabase variables optional once the app runs without
 * Supabase (AUTH_PROVIDER=haat + STORAGE_PROVIDER=s3, ADR-014), and requires
 * them otherwise. So a missing value here means a Supabase code path was
 * reached in a Supabase-free deployment — a wiring bug worth a loud,
 * specific error rather than the SDK's "supabaseUrl is required".
 *
 * Safe to import from client and server code (reads only what lib/env
 * exposes in that runtime).
 */

import { env } from "@/lib/env";

function missing(name: string): never {
  throw new Error(
    `${name} is not set, but a Supabase code path ran. Either set it, or check AUTH_PROVIDER / STORAGE_PROVIDER — with haat + s3 nothing should reach Supabase.`,
  );
}

/** Project URL + anon key — the user-scoped client. */
export function supabasePublicConfig(): { url: string; anonKey: string } {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? missing("NEXT_PUBLIC_SUPABASE_URL");
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? missing("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return { url, anonKey };
}

/** Project URL + service-role key — server-only, bypasses RLS. */
export function supabaseServiceConfig(): { url: string; serviceRoleKey: string } {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? missing("NEXT_PUBLIC_SUPABASE_URL");
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY ?? missing("SUPABASE_SERVICE_ROLE_KEY");
  return { url, serviceRoleKey };
}
