"use client";

/**
 * GST verification form — single short submit.
 *
 * Renders a "verified" card when the seller has already added a GSTIN, so
 * this component is safe to render unconditionally from the page. Returning
 * sellers don't see the form again unless support clears the record.
 */

import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type GstActionState, verifyGstNumber } from "@/lib/seller/actions";

const initial: GstActionState = { ok: false };

export function GstForm({
  alreadyVerified,
  existingGst,
}: {
  alreadyVerified: boolean;
  existingGst: string | null;
}) {
  const router = useRouter();
  const [state, setState] = useState<GstActionState>(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (state.ok && state.verified) router.refresh();
  }, [state.ok, state.verified, router]);

  if (alreadyVerified) {
    return (
      <div className="border-sage/40 bg-sage-l rounded-card flex items-start gap-3 border p-4">
        <CheckCircle size={22} weight="fill" className="text-sage shrink-0" />
        <div>
          <p className="text-body text-ink">GST on file</p>
          <p className="text-caption text-stone mt-1 font-mono">{existingGst}</p>
        </div>
      </div>
    );
  }

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await verifyGstNumber(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-3"
      noValidate
    >
      <div>
        <Label htmlFor="gstNumber" required>
          GSTIN
        </Label>
        <Input
          id="gstNumber"
          name="gstNumber"
          autoComplete="off"
          maxLength={15}
          placeholder="08ABCDE1234F1Z5"
          className="uppercase font-mono"
        />
        <FieldHint>15 characters. We pull the registered legal name from GSTN.</FieldHint>
        <FieldError message={state.fieldErrors?.gstNumber} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <Button type="submit" isLoading={pending}>
        Verify GSTIN
      </Button>
    </form>
  );
}
