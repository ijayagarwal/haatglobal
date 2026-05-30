"use client";

/**
 * Bank account form — IFSC + account number + holder name → penny-drop.
 *
 * Three success states from the verifier:
 *   exact   → sage card, masked account + matched name.
 *   fuzzy   → sage card with a "close match" note (e.g. "Rajesh K. Sharma"
 *             vs "Rajesh Kumar Sharma"). The seller may correct or accept.
 *   mismatch (verifier returned an error) → renders inline under the holder
 *             name field with the bank-side name embedded in the message.
 *
 * The plaintext account number never leaves the form after submit: state
 * holds the maskedAccount returned by the action, not the typed value.
 */

import { CheckCircle, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type BankActionState, verifyBankAccount } from "@/lib/seller/actions";

const initial: BankActionState = { ok: false };

export function BankForm({
  alreadyVerified,
  existingMasked,
  existingIfsc,
  existingName,
  defaultName,
}: {
  alreadyVerified: boolean;
  existingMasked: string | null;
  existingIfsc: string | null;
  existingName: string | null;
  defaultName?: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<BankActionState>(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (state.ok && state.verified) router.refresh();
  }, [state.ok, state.verified, router]);

  if (alreadyVerified) {
    return (
      <VerifiedCard
        masked={existingMasked ?? "****"}
        ifsc={existingIfsc ?? ""}
        matchedName={existingName ?? ""}
      />
    );
  }

  if (state.ok && state.verified) {
    return (
      <div className="flex flex-col gap-4">
        <VerifiedCard
          masked={state.maskedAccount ?? "****"}
          ifsc={state.ifsc ?? ""}
          matchedName={state.matchedName ?? ""}
        />
        {state.matchMode === "fuzzy" && (
          <div className="border-amber/40 bg-amber-l/30 rounded-card flex items-start gap-3 border p-4">
            <WarningCircle size={22} weight="fill" className="text-amber shrink-0" />
            <div>
              <p className="text-body-sm text-ink">Close match accepted</p>
              <p className="text-caption text-stone mt-1">
                The bank has "{state.matchedName}" on file. We're treating this as the same person —
                payouts will work. If this looks wrong, contact support.
              </p>
            </div>
          </div>
        )}
        <div>
          <Button asChild size="lg">
            <Link href="/seller/signup/complete">Finish — see your shop</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await verifyBankAccount(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-4"
      noValidate
    >
      <div>
        <Label htmlFor="ifsc" required>
          IFSC
        </Label>
        <Input
          id="ifsc"
          name="ifsc"
          autoComplete="off"
          maxLength={11}
          placeholder="HDFC0001234"
          className="uppercase font-mono"
        />
        <FieldHint>11 characters. Find it on a cheque or your bank's app.</FieldHint>
        <FieldError message={state.fieldErrors?.ifsc} />
      </div>

      <div>
        <Label htmlFor="accountNumber" required>
          Account number
        </Label>
        <Input
          id="accountNumber"
          name="accountNumber"
          inputMode="numeric"
          autoComplete="off"
          maxLength={18}
          placeholder="9 to 18 digits"
          className="font-mono"
        />
        <FieldHint>
          Stored encrypted. We display only the last four digits everywhere else.
        </FieldHint>
        <FieldError message={state.fieldErrors?.accountNumber} />
      </div>

      <div>
        <Label htmlFor="accountHolderName" required>
          Account holder name
        </Label>
        <Input
          id="accountHolderName"
          name="accountHolderName"
          autoComplete="name"
          defaultValue={defaultName ?? ""}
          placeholder="Exactly as your bank has it"
        />
        <FieldHint>Initials and middle names are fine; we match liberally.</FieldHint>
        <FieldError message={state.fieldErrors?.accountHolderName} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <Button type="submit" isLoading={pending}>
        Verify — send ₹1 deposit
      </Button>
      <p className="text-caption text-stone">
        We send a ₹1 deposit and read the name back from the bank. Takes a few seconds.
      </p>
    </form>
  );
}

function VerifiedCard({
  masked,
  ifsc,
  matchedName,
}: {
  masked: string;
  ifsc: string;
  matchedName: string;
}) {
  return (
    <div className="border-sage/40 bg-sage-l rounded-card flex items-start gap-3 border p-5">
      <CheckCircle size={24} weight="fill" className="text-sage shrink-0" />
      <div>
        <p className="text-body text-ink">Bank verified</p>
        <p className="text-caption text-stone mt-1 font-mono">
          {matchedName} · {ifsc} · {masked}
        </p>
        <p className="text-caption text-stone mt-1">
          Payouts will go here in INR. You can change this later from settings.
        </p>
      </div>
    </div>
  );
}
