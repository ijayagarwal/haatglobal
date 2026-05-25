"use client";

/**
 * Supabase client for Client Components (browser runtime).
 *
 * Uses the anon key. RLS enforces row access. Safe to call in "use client"
 * components and hooks. Reads NEXT_PUBLIC_* env (the only vars available
 * client-side).
 */

import { createBrowserClient } from "@supabase/ssr";
import { env } from "@/lib/env";

export function createSupabaseBrowserClient() {
  return createBrowserClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
