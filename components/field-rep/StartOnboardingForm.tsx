"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type RepActionState, startRepOnboarding } from "@/lib/field-rep/actions";

const initial: RepActionState = { ok: false };

export function StartOnboardingForm() {
  const [state, setState] = useState<RepActionState>(initial);
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await startRepOnboarding(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-4"
      noValidate
    >
      <div>
        <Label htmlFor="sellerName" required>
          Seller's name
        </Label>
        <Input id="sellerName" name="sellerName" autoComplete="off" placeholder="Priya Sharma" />
        <FieldError message={state.fieldErrors?.sellerName} />
      </div>

      <div>
        <Label htmlFor="sellerEmail" required>
          Seller's email
        </Label>
        <Input
          id="sellerEmail"
          name="sellerEmail"
          type="email"
          autoComplete="off"
          placeholder="seller@example.in"
        />
        <FieldHint>
          They'll claim this account by invite later. Must not be your own email.
        </FieldHint>
        <FieldError message={state.fieldErrors?.sellerEmail} />
      </div>

      <div>
        <Label htmlFor="sellerPhone" required>
          Seller's mobile (Aadhaar-linked)
        </Label>
        <Input
          id="sellerPhone"
          name="sellerPhone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="98xxxxxxxx"
        />
        <FieldHint>
          OTP goes here, never to your phone. The system rejects your own number.
        </FieldHint>
        <FieldError message={state.fieldErrors?.sellerPhone} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <Button type="submit" isLoading={pending}>
        Create the onboarding
      </Button>
    </form>
  );
}
