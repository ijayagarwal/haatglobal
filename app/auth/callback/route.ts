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
import { authUserFromSupabase } from "@/lib/auth/auth-user";
import { ensureProfile } from "@/lib/auth/session";
import { supabasePublicConfig } from "@/lib/auth/supabase-config";
import { sendWelcomeBuyerEmail, sendWelcomeSellerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";
import { safeInternalPath } from "@/lib/security/safe-path";

function safeNext(raw: string | null): string {
  return safeInternalPath(raw);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  // The public origin, never the request's: behind the AWS host's proxy the
  // request origin is http://localhost:3000 (lib/app-url.ts).
  const origin = new URL(env.NEXT_PUBLIC_APP_URL).origin;

  // AUTH_PROVIDER=haat (ADR-014): Supabase codes are worthless now — e.g. a
  // confirmation email sent before the switch. Send them to sign in instead
  // of a Supabase exchange that can only fail. Better Auth flows return
  // through /auth/complete.
  if (env.AUTH_PROVIDER === "haat") {
    const next = safeNext(searchParams.get("next"));
    return NextResponse.redirect(`${origin}/login?next=${encodeURIComponent(next)}`);
  }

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
  const { url, anonKey } = supabasePublicConfig();

  const supabase = createServerClient(url, anonKey, {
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
  });

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Could not complete sign-in.")}`,
    );
  }

  if (data.user) {
    const intent = data.user.user_metadata?.intent;
    // First OAuth sign-in won't have a profile yet — create it. `created`
    // is true only on that first insert, so the welcome email fires once,
    // not on every subsequent login.
    const { created } = await ensureProfile(
      authUserFromSupabase(data.user),
      intent === "seller" ? { type: "seller" } : undefined,
    );
    if (created) {
      const email = data.user.email;
      const name =
        (data.user.user_metadata?.name as string | undefined) ??
        (data.user.user_metadata?.full_name as string | undefined);
      if (email) {
        // Fire-and-forget — a mail hiccup must never block sign-in.
        if (intent === "seller") {
          void sendWelcomeSellerEmail(email, name);
        } else {
          void sendWelcomeBuyerEmail(email, name);
        }
      }
    }

    // Seller-intent resume: email-confirmation links sometimes arrive
    // without the ?next we set at signUp (template edits, link rewrites,
    // or the user signing in from a different device). registerSeller
    // stamps intent:"seller" in user_metadata at signup — when we see it
    // and the destination is the bare homepage, resume the onboarding
    // instead of stranding the new seller on the storefront.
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
