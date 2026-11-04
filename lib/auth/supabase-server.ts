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
import { supabasePublicConfig, supabaseServiceConfig } from "./supabase-config";

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = supabasePublicConfig();

  return createServerClient(url, anonKey, {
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
  const { url, serviceRoleKey } = supabaseServiceConfig();
  return createServerClient(url, serviceRoleKey, {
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

/**
 * Storage-targeted service client — same role as createSupabaseServiceClient
 * but pins the client to the canonical Supabase project URL (SUPABASE_API_URL)
 * when set, falling back to the public URL otherwise.
 *
 * Why a separate client: Supabase Pro custom domains proxy auth + REST
 * reliably, but signed-upload tokens (createSignedUploadUrl) are minted
 * against the canonical hostname. PUTting the file to the custom-domain
 * version of the signed URL fails token validation in browser. Read paths
 * (public URLs we embed in <img src>) are still served from the public URL
 * via the custom-domain CDN, so this only affects the write/mint path.
 */
export function createSupabaseStorageClient() {
  const service = supabaseServiceConfig();
  const url = env.SUPABASE_API_URL ?? service.url;
  return createServerClient(url, service.serviceRoleKey, {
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
