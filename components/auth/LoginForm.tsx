"use client";

/**
 * Login form. Two modes — password and magic link — toggled client-side. Both
 * post to their respective Server Actions via useActionState. `next` (the
 * intended post-login path) is carried through as a hidden field.
 */

import Link from "next/link";
import { useActionState, useState } from "react";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { loginWithMagicLink, loginWithPassword } from "@/lib/auth/actions";
import type { AuthActionState } from "@/lib/auth/schemas";

const initial: AuthActionState = { ok: false };

export function LoginForm({
  next = "/",
  email,
  notice,
}: {
  next?: string;
  email?: string;
  /** A sign-in that failed before reaching this page (Google, email link). */
  notice?: string;
}) {
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [pwState, pwAction, pwPending] = useActionState(loginWithPassword, initial);
  const [mlState, mlAction, mlPending] = useActionState(loginWithMagicLink, initial);

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">Welcome back</h1>
      <p className="text-body text-stone mb-8">Sign in to continue to haat.</p>

      {notice && (
        <p role="alert" className="text-caption text-brick mb-6">
          {notice}
        </p>
      )}

      <GoogleButton next={next} />

      <div className="my-6 flex items-center gap-4">
        <span className="bg-mist h-px flex-1" />
        <span className="text-caption text-stone">or with email</span>
        <span className="bg-mist h-px flex-1" />
      </div>

      {mode === "password" ? (
        <form action={pwAction} className="flex flex-col gap-4" noValidate>
          <input type="hidden" name="next" value={next} />
          <div>
            <Label htmlFor="email" required>
              Email
            </Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              defaultValue={email}
            />
            <FieldError message={pwState.fieldErrors?.email} />
          </div>
          <div>
            <Label htmlFor="password" required>
              Password
            </Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Your password"
            />
            <FieldError message={pwState.fieldErrors?.password} />
          </div>
          {pwState.message && !pwState.ok && (
            <p role="alert" className="text-caption text-brick">
              {pwState.message}
            </p>
          )}
          <Button type="submit" fullWidth isLoading={pwPending}>
            Sign in
          </Button>
          <button
            type="button"
            onClick={() => setMode("magic")}
            className="text-body-sm text-stone hover:text-ink text-center transition-colors underline-offset-4 hover:underline"
          >
            Forgot password? Email me a sign-in link instead.
          </button>
        </form>
      ) : (
        <form action={mlAction} className="flex flex-col gap-4" noValidate>
          {mlState.ok ? (
            <p role="status" className="text-body text-sage text-center">
              {mlState.message}
            </p>
          ) : (
            <>
              <div>
                <Label htmlFor="ml-email" required>
                  Email
                </Label>
                <Input
                  id="ml-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  defaultValue={email}
                />
                <FieldError message={mlState.fieldErrors?.email} />
              </div>
              {mlState.message && !mlState.ok && (
                <p role="alert" className="text-caption text-brick">
                  {mlState.message}
                </p>
              )}
              <Button type="submit" fullWidth isLoading={mlPending}>
                Email me a link
              </Button>
              <button
                type="button"
                onClick={() => setMode("password")}
                className="text-body-sm text-stone hover:text-ink text-center transition-colors"
              >
                Use a password instead
              </button>
            </>
          )}
        </form>
      )}

      <p className="text-body-sm text-stone mt-8 text-center">
        New to haat?{" "}
        <Link href="/signup" className="text-ink underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </div>
  );
}
