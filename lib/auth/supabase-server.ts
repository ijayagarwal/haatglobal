/**
 * Supabase client for Server Components and Server Actions.
 *
 * Uses @supabase/ssr with the getAll/setAll cookie API (0.10.x) and Next 16's
 * async cookies(). Anon key + RLS govern access; this is the user-scoped
 * client. For privileged operations (bypassing RLS) use the service client.
 *
 * Server Components CANNOT write cookies — the try/catch around setAll absorbs
 * that. Session refresh happens in middleware (P1.C094), so the swallow is
 * safe.
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();

  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component (read-only cookies). Middleware
          // refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

/**
 * Service-role client — bypasses RLS. Use ONLY in trusted server code for
 * admin / system operations (payouts, escrow release, cross-user reads).
 * NEVER expose to the browser. No cookie wiring; it's not user-scoped.
 */
export function createSupabaseServiceClient() {
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {
        // no-op: service client is not session-bound
      },
    },
  });
}
