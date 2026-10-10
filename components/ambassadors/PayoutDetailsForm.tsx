"use client";

/**
 * Payout details — bank (India), UPI (India) or PayPal (everywhere else).
 * Account numbers and PAN are encrypted at rest; we show back only the
 * last four digits.
 */

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { toast } from "@/components/ui/Toaster";
import { type AmbassadorFormState, savePayoutDetails } from "@/lib/ambassadors/actions";

type Method = "bank_in" | "upi" | "paypal";

export function PayoutDetailsForm({
  current,
  defaultMethod,
}: {
  current: {
    method: Method | null;
    accountName: string | null;
    ifsc: string | null;
    last4: string | null;
    upiId: string | null;
    paypalEmail: string | null;
    hasPan: boolean;
  };
  defaultMethod: Method;
}) {
  const [state, action] = useActionState<AmbassadorFormState, FormData>(savePayoutDetails, null);
  const [method, setMethod] = useState<Method>(current.method ?? defaultMethod);
  const err = state?.fieldErrors ?? {};

  useEffect(() => {
    if (state?.ok && state.message) toast.success(state.message);
  }, [state]);

  const options: Array<{ value: Method; label: string; sub: string }> = [
    { value: "bank_in", label: "Indian bank account", sub: "NEFT / IMPS" },
    { value: "upi", label: "UPI", sub: "India" },
    { value: "paypal", label: "PayPal", sub: "Outside India" },
  ];

  return (
    <form action={action} className="flex flex-col gap-5">
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Pay me by</legend>
        {options.map((o) => (
          <label
            key={o.value}
            className={`flex cursor-pointer items-start gap-2.5 rounded-card border p-3 ${
              method === o.value ? "border-ink bg-bone-d" : "border-mist"
            }`}
          >
            <input
              type="radio"
              name="method"
              value={o.value}
              checked={method === o.value}
              onChange={() => setMethod(o.value)}
              className="mt-0.5"
            />
            <span>
              <span className="text-body text-ink block">{o.label}</span>
              <span className="text-caption text-stone">{o.sub}</span>
            </span>
          </label>
        ))}
      </fieldset>

      <div>
        <Label htmlFor="accountName" required>
          {method === "paypal" ? "Name on your PayPal account" : "Account holder's name"}
        </Label>
        <Input
          id="accountName"
          name="accountName"
          defaultValue={current.accountName ?? ""}
          maxLength={120}
        />
        <FieldError message={err.accountName} />
      </div>

      {method === "bank_in" && (
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <Label htmlFor="accountNumber" required>
              Account number
            </Label>
            <Input
              id="accountNumber"
              name="accountNumber"
              inputMode="numeric"
              autoComplete="off"
              placeholder={current.last4 ? `On file: ••••${current.last4}` : ""}
            />
            <FieldError message={err.accountNumber} />
          </div>
          <div>
            <Label htmlFor="ifsc" required>
              IFSC
            </Label>
            <Input id="ifsc" name="ifsc" defaultValue={current.ifsc ?? ""} className="uppercase" />
            <FieldError message={err.ifsc} />
          </div>
        </div>
      )}
      {method === "upi" && (
        <div>
          <Label htmlFor="upiId" required>
            UPI id
          </Label>
          <Input
            id="upiId"
            name="upiId"
            defaultValue={current.upiId ?? ""}
            placeholder="name@bank"
          />
          <FieldError message={err.upiId} />
        </div>
      )}
      {method === "paypal" && (
        <div>
          <Label htmlFor="paypalEmail" required>
            PayPal email
          </Label>
          <Input
            id="paypalEmail"
            name="paypalEmail"
            type="email"
            defaultValue={current.paypalEmail ?? ""}
          />
          <FieldError message={err.paypalEmail} />
        </div>
      )}
      {method !== "paypal" && (
        <div>
          <Label htmlFor="pan">PAN (optional)</Label>
          <Input
            id="pan"
            name="pan"
            className="uppercase"
            placeholder={current.hasPan ? "On file — enter again to change" : "ABCDE1234F"}
          />
          <FieldError message={err.pan} />
          <p className="text-caption text-stone mt-1">
            Indian tax law requires TDS on commission above the annual threshold; with your PAN on
            file it's deducted at the lower rate and shows in your Form 26AS.
          </p>
        </div>
      )}

      {state && !state.ok && state.message && (
        <p role="alert" className="text-brick text-body-sm">
          {state.message}
        </p>
      )}
      <SaveButton />
    </form>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <div>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save payout details"}
      </Button>
    </div>
  );
}
