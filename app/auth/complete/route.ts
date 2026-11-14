/**
 * GET /auth/complete — the return point for every Better Auth browser
 * round-trip when AUTH_PROVIDER=haat (ADR-014): email confirmation, magic
 * link and Google. The haat-mode twin of /auth/callback.
 *
 * Better Auth has already set (or refused) the session by the time the
 * browser lands here. This step makes sure the public.users profile exists
 * (seller intent → type seller), sends the welcome email only when the
 * profile was just created, applies the seller-resume rule, and redirects
 * to a same-site `next`. The decisions live in lib/auth/completion.ts.
 *
 * In Supabase mode this route does not exist.
 */

import { type NextRequest, NextResponse } from "next/server";
import { appUrl } from "@/lib/app-url";
import { planCompletion } from "@/lib/auth/completion";
import { ensureProfile, getUser } from "@/lib/auth/session";
import { sendWelcomeBuyerEmail, sendWelcomeSellerEmail } from "@/lib/email/senders";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  if (env.AUTH_PROVIDER !== "haat") {
    return new NextResponse("Not found", { status: 404 });
  }

  const { searchParams } = request.nextUrl;
  const error = searchParams.get("error");
  const plan = planCompletion({
    error,
    next: searchParams.get("next"),
    user: error ? null : await getUser(),
  });

  if (plan.kind === "redirect") {
    return NextResponse.redirect(appUrl(plan.to));
  }

  // First sign-in (Google, magic link) has no profile yet — create it.
  // `created` is true only on that first insert, so the welcome email fires
  // once, not on every later sign-in. Email/password sign-ups already made
  // their profile (and sent the welcome) at signup, so they skip it here.
  const { created } = await ensureProfile(
    plan.user,
    plan.profileType ? { type: plan.profileType } : undefined,
  );
  if (created && plan.user.email) {
    // Fire-and-forget — a mail hiccup must never block sign-in.
    if (plan.welcome === "seller") {
      void sendWelcomeSellerEmail(plan.user.email, plan.user.name);
    } else {
      void sendWelcomeBuyerEmail(plan.user.email, plan.user.name);
    }
  }

  return NextResponse.redirect(appUrl(plan.to));
}
