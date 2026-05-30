"use client";

/**
 * IEC (Import Export Code) verification form.
 *
 * Same shape as <GstForm /> but for DGFT-issued IEC. Adds the export-licence
 * signal that lifts a seller toward the Trade tier eventually (Phase 5).
 */

import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type IecActionState, verifyIecCode } from "@/lib/seller/actions";

const initial: IecActionState = { ok: false };

export function IecForm({
  alreadyVerified,
  existingIec,
}: {
  alreadyVerified: boolean;
  existingIec: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<IecActionState>(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (state.ok && state.verified) router.refresh();
  }, [state.ok, state.verified, router]);

  if (alreadyVerified) {
    return (
      <div className="border-sage/40 bg-sage-l rounded-card flex items-start gap-3 border p-4">
        <CheckCircle size={22} weight="fill" className="text-sage shrink-0" />
        <div>
          <p className="text-body text-ink">IEC on file</p>
          <p className="text-caption text-stone mt-1 font-mono">{existingIec}</p>
        </div>
      </div>
    );
  }

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await verifyIecCode(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-3"
      noValidate
    >
      <div>
        <Label htmlFor="iecCode" required>
          IEC
        </Label>
        <Input
          id="iecCode"
          name="iecCode"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          placeholder="1234567890"
          className="font-mono"
        />
        <FieldHint>10 digits, issued by DGFT.</FieldHint>
        <FieldError message={state.fieldErrors?.iecCode} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <Button type="submit" isLoading={pending}>
        Verify IEC
      </Button>
    </form>
  );
}
