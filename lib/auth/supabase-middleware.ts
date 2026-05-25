/**
 * Supabase session refresh for middleware.
 *
 * Runs on every matched request to keep the auth session fresh (refresh tokens
 * rotate). Returns the NextResponse with updated cookies. The root middleware
 * (P1.C094) calls this.
 *
 * Pattern per @supabase/ssr Next.js middleware guidance: read cookies from the
 * request, write refreshed cookies to BOTH the request (for downstream Server
 * Components in the same pass) and the response (for the browser).
 */

import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // IMPORTANT: getUser() (not getSession()) revalidates the token with the
  // auth server. Required for the refresh to actually happen.
  await supabase.auth.getUser();

  return response;
}
