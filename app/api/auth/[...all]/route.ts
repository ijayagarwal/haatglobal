/**
 * /api/auth/* — Better Auth's HTTP endpoints (AUTH_PROVIDER=haat, ADR-014).
 *
 * The browser reaches these only through links and redirects: the email
 * confirmation link (/verify-email), the magic link (/magic-link/verify) and
 * Google's return (/callback/google — the OAuth client's redirect URI is
 * {NEXT_PUBLIC_APP_URL}/api/auth/callback/google). Sign-up and sign-in start
 * in our Server Actions; lib/auth/better-auth.ts disables those paths here.
 *
 * In Supabase mode every path is a 404, and the Better Auth instance is
 * never built.
 */

import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth/better-auth";
import { env } from "@/lib/env";

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

const handle = (request: Request): Promise<Response> => {
  if (env.AUTH_PROVIDER !== "haat") return Promise.resolve(notFound());
  return getAuth().handler(request);
};

const handlers = toNextJsHandler(handle);

export const GET = handlers.GET;
export const POST = handlers.POST;
export const PATCH = handlers.PATCH;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;
