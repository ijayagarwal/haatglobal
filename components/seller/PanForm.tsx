"use client";

/**
 * PAN form — PAN + name + cancelled-cheque upload.
 *
 * Single Server Action handles validation, storage upload (Supabase
 * Storage `kyc` bucket, private), and the mock NSDL call. On success the
 * sellers row is updated and the parent page is told to re-fetch (so the
 * verified-state card replaces this form). The cheque file is sent
 * in-band via FormData — Next 16 server actions accept File when the
 * server-action body limit is bumped (next.config.ts → 2mb).
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type PanActionState, verifyPanWithCheque } from "@/lib/seller/actions";

const initial: PanActionState = { ok: false };

export function PanForm({ defaultName }: { defaultName?: string | null }) {
  const router = useRouter();
  const [state, setState] = useState<PanActionState>(initial);
  const [pending, startTransition] = useTransition();
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (state.ok && state.verified) {
      router.refresh();
    }
  }, [state.ok, state.verified, router]);

  if (state.ok && state.verified) {
    return (
      <div
        role="status"
        className="border-sage/40 bg-sage-l text-ink rounded-card border px-4 py-3 text-body-sm"
      >
        PAN {state.maskedPan ?? "verified"}. Loading the next step…
      </div>
    );
  }

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await verifyPanWithCheque(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-4"
      noValidate
      encType="multipart/form-data"
    >
      <div>
        <Label htmlFor="pan" required>
          PAN
        </Label>
        <Input
          id="pan"
          name="pan"
          autoComplete="off"
          maxLength={10}
          placeholder="ABCDE1234F"
          className="uppercase"
        />
        <FieldError message={state.fieldErrors?.pan} />
      </div>

      <div>
        <Label htmlFor="nameOnPan" required>
          Name as on PAN
        </Label>
        <Input
          id="nameOnPan"
          name="nameOnPan"
          autoComplete="name"
          defaultValue={defaultName ?? ""}
          placeholder="Exactly as it appears"
        />
        <FieldError message={state.fieldErrors?.nameOnPan} />
      </div>

      <div>
        <Label htmlFor="cheque" required>
          Cancelled cheque
        </Label>
        <div className="border-mist hover:border-stone bg-paper rounded-input flex items-center justify-between gap-3 border border-dashed px-4 py-3 transition-colors">
          <div className="min-w-0 flex-1">
            <p className="text-body-sm text-ink truncate">
              {fileName ?? "JPG, PNG, WebP, or PDF · up to 5 MB"}
            </p>
            {!fileName && (
              <p className="text-caption text-stone mt-0.5">
                Cross the cheque and write "CANCELLED" before photographing.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="text-body-sm text-ink underline-offset-4 hover:underline"
          >
            {fileName ? "Replace" : "Choose file"}
          </button>
          <input
            ref={fileInputRef}
            id="cheque"
            name="cheque"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
            className="sr-only"
          />
        </div>
        <FieldHint>
          Stored privately. Only haat support staff can read it for verification.
        </FieldHint>
        <FieldError message={state.fieldErrors?.cheque} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <Button type="submit" isLoading={pending}>
        Verify PAN
      </Button>
    </form>
  );
}
