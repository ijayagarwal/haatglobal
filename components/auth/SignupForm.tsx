"use client";

/**
 * Buyer signup form. Uses React 19 useActionState against the signUpBuyer
 * Server Action. On email-confirmation-required, shows a success message;
 * otherwise the action redirects.
 */

import Link from "next/link";
import { useActionState, useState } from "react";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { signUpBuyer } from "@/lib/auth/actions";
import type { AuthActionState } from "@/lib/auth/schemas";

const initial: AuthActionState = { ok: false };

export function SignupForm({ initialEmail = "" }: { initialEmail?: string }) {
  const [state, formAction, pending] = useActionState(signUpBuyer, initial);
  const [buyerKind, setBuyerKind] = useState<"individual" | "business">("individual");
  // Controlled so we can prefill the sign-in link when the email already has
  // an account, and to carry an email captured by the signup prompt modal.
  const [email, setEmail] = useState(initialEmail);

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

        {/* Account type — keeps signup simple: individual by default, with
            optional business details revealed only if they pick business. */}
        <fieldset>
          <span className="text-label text-stone mb-2 block uppercase tracking-[1.5px]">
            I'm shopping as
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(["individual", "business"] as const).map((kind) => (
              <label
                key={kind}
                className={`flex cursor-pointer items-center gap-2 rounded-card border p-3 text-body-sm transition-colors ${
                  buyerKind === kind
                    ? "border-ink bg-bone-d text-ink"
                    : "border-mist text-stone hover:border-stone"
                }`}
              >
                <input
                  type="radio"
                  name="buyerKind"
                  value={kind}
                  checked={buyerKind === kind}
                  onChange={() => setBuyerKind(kind)}
                  className="accent-ink"
                />
                <span className="capitalize">
                  {kind === "business" ? "A business" : "An individual"}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {buyerKind === "business" && (
          <div className="border-mist bg-bone-d/40 flex flex-col gap-4 rounded-card border p-4">
            <p className="text-caption text-stone">
              Optional — add as much or as little as you like. You can fill these in later.
            </p>
            <div>
              <Label htmlFor="businessName">Business name</Label>
              <Input id="businessName" name="businessName" placeholder="Acme Imports LLC" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="headquartersCountry">Headquarters country</Label>
                <Input
                  id="headquartersCountry"
                  name="headquartersCountry"
                  placeholder="United States"
                />
              </div>
              <div>
                <Label htmlFor="registrationNumber">Registration number</Label>
                <Input id="registrationNumber" name="registrationNumber" placeholder="Optional" />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="website">Website</Label>
                <Input id="website" name="website" placeholder="acme.com" />
              </div>
              <div>
                <Label htmlFor="businessEmail">Business email</Label>
                <Input
                  id="businessEmail"
                  name="businessEmail"
                  type="email"
                  placeholder="orders@acme.com"
                />
              </div>
            </div>
          </div>
        )}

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
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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

        {state.message &&
          !state.ok &&
          (state.alreadyRegistered ? (
            <div
              role="alert"
              className="border-mist bg-bone-d/40 text-body-sm flex flex-col gap-1 rounded-card border p-4"
            >
              <p className="text-ink">An account with this email already exists.</p>
              <Link
                href={`/login?email=${encodeURIComponent(email)}`}
                className="text-ink font-medium underline underline-offset-4"
              >
                Sign in instead
              </Link>
            </div>
          ) : (
            <p role="alert" className="text-caption text-brick">
              {state.message}
            </p>
          ))}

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
