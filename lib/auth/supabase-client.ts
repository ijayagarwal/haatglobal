"use client";

/**
 * Supabase client for Client Components (browser runtime).
 *
 * Uses the anon key. RLS enforces row access. Safe to call in "use client"
 * components and hooks. Reads NEXT_PUBLIC_* env (the only vars available
 * client-side).
 */

import { createBrowserClient } from "@supabase/ssr";
import { supabasePublicConfig } from "./supabase-config";

export function createSupabaseBrowserClient() {
  const { url, anonKey } = supabasePublicConfig();
  return createBrowserClient(url, anonKey);
}
