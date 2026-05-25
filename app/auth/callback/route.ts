/**
 * GET /auth/callback — the single return point for OAuth, email confirmation,
 * and magic-link sign-ins.
 *
 * @supabase/ssr uses the PKCE flow: the provider/email redirects here with a
 * `?code=`. We exchange it for a session (cookies written by the SSR client),
 * ensure the profile row exists, then bounce to `next` (validated to be a
 * same-origin path).
 */

import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { ensureProfile } from "@/lib/auth/session";
import { env } from "@/lib/env";

function safeNext(raw: string | null): string {
  return raw?.startsWith("/") ? raw : "/";
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  const errorDescription = searchParams.get("error_description");

  if (errorDescription) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorDescription)}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  // Build a response we can attach refreshed cookies to.
  const response = NextResponse.redirect(`${origin}${next}`);

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Could not complete sign-in.")}`,
    );
  }

  if (data.user) {
    // First OAuth sign-in won't have a profile yet — create it.
    await ensureProfile(data.user);
  }

  return response;
}
