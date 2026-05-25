"use client";

/**
 * Buyer signup form. Uses React 19 useActionState against the signUpBuyer
 * Server Action. On email-confirmation-required, shows a success message;
 * otherwise the action redirects.
 */

import Link from "next/link";
import { useActionState } from "react";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { signUpBuyer } from "@/lib/auth/actions";
import type { AuthActionState } from "@/lib/auth/schemas";

const initial: AuthActionState = { ok: false };

export function SignupForm() {
  const [state, formAction, pending] = useActionState(signUpBuyer, initial);

  if (state.ok && state.message) {
    return (
      <div className="text-center">
        <h1 className="font-serif text-h2 mb-3">Almost there.</h1>
        <p className="text-body text-stone">{state.message}</p>
        <Link href="/login" className="text-ink mt-6 inline-block underline underline-offset-4">
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">Create your account</h1>
      <p className="text-body text-stone mb-8">
        Buy authentic, made-in-India products — one honest price, shipped worldwide.
      </p>

      <GoogleButton />

      <div className="my-6 flex items-center gap-4">
        <span className="bg-mist h-px flex-1" />
        <span className="text-caption text-stone">or with email</span>
        <span className="bg-mist h-px flex-1" />
      </div>

      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <div>
          <Label htmlFor="name" required>
            Name
          </Label>
          <Input id="name" name="name" autoComplete="name" placeholder="Ananya Sharma" />
          <FieldError message={state.fieldErrors?.name} />
        </div>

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
          />
          <FieldError message={state.fieldErrors?.email} />
        </div>

        <div>
          <Label htmlFor="password" required>
            Password
          </Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
          <FieldError message={state.fieldErrors?.password} />
        </div>

        <label className="text-body-sm text-stone flex items-start gap-2">
          <input type="checkbox" name="marketingOptIn" className="accent-ink mt-1" />
          <span>Send me the haat journal and occasional product news.</span>
        </label>

        {state.message && !state.ok && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}

        <Button type="submit" fullWidth isLoading={pending}>
          Create account
        </Button>

        <p className="text-caption text-stone text-center">
          By continuing you agree to haat's{" "}
          <Link href="/legal/terms" className="text-ink underline underline-offset-2">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/legal/privacy" className="text-ink underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </p>
      </form>

      <p className="text-body-sm text-stone mt-8 text-center">
        Already have an account?{" "}
        <Link href="/login" className="text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
