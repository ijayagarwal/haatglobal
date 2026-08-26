"use client";

/**
 * Seller signup Step 1 (Account). Google OAuth (carries next=business) or
 * email/password + Seller Terms acceptance. On confirmation-required, shows
 * the check-email state; otherwise the action redirects to business basics.
 */

import Link from "next/link";
import { useActionState } from "react";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import type { AuthActionState } from "@/lib/auth/schemas";
import { registerSeller } from "@/lib/seller/actions";

const initial: AuthActionState = { ok: false };

export function SellerAccountForm() {
  const [state, action, pending] = useActionState(registerSeller, initial);

  if (state.ok && state.message) {
    return (
      <div>
        <h1 className="font-serif text-h1 mb-3">Almost there.</h1>
        <p className="text-body text-stone">{state.message}</p>
        {/* next carries the onboarding destination so a password sign-in
            after email confirmation resumes setup instead of landing on
            the homepage. */}
        <Link
          href={`/login?next=${encodeURIComponent("/seller/signup/business")}`}
          className="text-ink mt-6 inline-block underline underline-offset-4"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">Start selling on haat</h1>
      <p className="text-body text-stone mb-8">
        Reach buyers in 75+ countries. We handle the language, compliance, and logistics — you focus
        on the craft.
      </p>

      <GoogleButton next="/seller/signup/business" />

      <div className="my-6 flex items-center gap-4">
        <span className="bg-mist h-px flex-1" />
        <span className="text-caption text-stone">or with email</span>
        <span className="bg-mist h-px flex-1" />
      </div>

      <form action={action} className="flex flex-col gap-4" noValidate>
        <div>
          <Label htmlFor="email" required>
            Email
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@business.in"
          />
          <FieldError message={state.fieldErrors?.email} />
        </div>
        <div>
          <Label htmlFor="phone" required>
            Mobile number
          </Label>
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="10-digit mobile"
          />
          <span className="text-caption text-stone mt-1 block">
            How we reach you about orders, payouts, and verification. Indian mobile only.
          </span>
          <FieldError message={state.fieldErrors?.phone} />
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

        <label className="text-body-sm text-ink flex items-start gap-2">
          <input type="checkbox" name="acceptTerms" className="accent-ink mt-1" />
          <span>
            I accept haat's{" "}
            <Link href="/legal/seller-agreement" className="underline underline-offset-2">
              Seller Terms
            </Link>
            .
          </span>
        </label>
        <FieldError message={state.fieldErrors?.acceptTerms} />

        {state.message && !state.ok && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}

        <Button type="submit" fullWidth isLoading={pending}>
          Create seller account
        </Button>
      </form>

      <p className="text-body-sm text-stone mt-8">
        Already selling on haat?{" "}
        <Link href="/login?next=/seller" className="text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </div>
  );
}
