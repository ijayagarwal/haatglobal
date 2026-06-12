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
  let next = safeNext(searchParams.get("next"));
  const errorDescription = searchParams.get("error_description");

  if (errorDescription) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorDescription)}`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  // Build the supabase client against a placeholder response; we pick the
  // final destination after the exchange (seller intent can re-route it).
  let response = NextResponse.redirect(`${origin}${next}`);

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

    // Seller-intent resume: email-confirmation links sometimes arrive
    // without the ?next we set at signUp (template edits, link rewrites,
    // or the user signing in from a different device). registerSeller
    // stamps intent:"seller" in user_metadata at signup — when we see it
    // and the destination is the bare homepage, resume the onboarding
    // instead of stranding the new seller on the storefront.
    const intent = data.user.user_metadata?.intent;
    if (intent === "seller" && next === "/") {
      next = "/seller/signup/business";
      const redirected = NextResponse.redirect(`${origin}${next}`);
      for (const cookie of response.cookies.getAll()) {
        redirected.cookies.set(cookie);
      }
      response = redirected;
    }
  }

  return response;
}
