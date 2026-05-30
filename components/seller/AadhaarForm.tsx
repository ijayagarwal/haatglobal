"use client";

/**
 * Aadhaar OTP form — two-stage flow inside one client component.
 *
 *   Stage "request": Aadhaar (12 digits) + phone → triggers OTP.
 *   Stage "otp":     6-digit code (auto-advance per character) → verifies.
 *   Stage "verified": success card with sage banner; parent page reloads to
 *                     show the unified verified state via server data.
 *
 * Stage is carried in the useActionState envelope, so the same `<form>` is
 * driven by two different Server Actions depending on which stage we're in.
 * A hidden `refId` ties stage 2's submit back to stage 1's OTP issue.
 */

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import {
  type AadhaarActionState,
  confirmAadhaarOtp,
  startAadhaarVerification,
} from "@/lib/seller/actions";

const initial: AadhaarActionState = { ok: false, stage: "request" };

export function AadhaarForm({ defaultPhone }: { defaultPhone?: string | null }) {
  const router = useRouter();
  const [state, setState] = useState<AadhaarActionState>(initial);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (state.stage === "verified") {
      router.refresh();
    }
  }, [state.stage, router]);

  if (state.stage === "verified") {
    return <SuccessBanner message="Aadhaar verified. Loading the next step…" />;
  }

  if (state.stage === "otp") {
    return (
      <form
        action={(fd) =>
          startTransition(async () => {
            const next = await confirmAadhaarOtp(state, fd);
            setState(next);
          })
        }
        className="flex flex-col gap-4"
        noValidate
      >
        <input type="hidden" name="refId" value={state.refId ?? ""} />
        <p className="text-body text-stone">
          We sent a 6-digit code to <strong className="text-ink">{state.maskedPhone}</strong>.{" "}
          <span className="block text-caption mt-1">In development the code is always 123456.</span>
        </p>

        <div>
          <Label htmlFor="otp" required>
            OTP
          </Label>
          <OtpInput name="otp" />
          <FieldError message={state.fieldErrors?.otp} />
        </div>

        {state.message && !state.ok && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}

        <div className="flex items-center gap-3">
          <Button type="submit" isLoading={pending}>
            Verify
          </Button>
          <button
            type="button"
            onClick={() => setState({ ok: false, stage: "request" })}
            className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
          >
            Use a different number
          </button>
        </div>
      </form>
    );
  }

  // Stage: request
  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await startAadhaarVerification(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-4"
      noValidate
    >
      <div>
        <Label htmlFor="aadhaar" required>
          Aadhaar number
        </Label>
        <Input
          id="aadhaar"
          name="aadhaar"
          inputMode="numeric"
          autoComplete="off"
          maxLength={12}
          placeholder="12 digits"
        />
        <FieldHint>
          We mask this. Only the last four digits ever appear after verification.
        </FieldHint>
        <FieldError message={state.fieldErrors?.aadhaar} />
      </div>

      <div>
        <Label htmlFor="phone" required>
          Mobile linked to Aadhaar
        </Label>
        <Input
          id="phone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          defaultValue={defaultPhone ?? ""}
          placeholder="98xxxxxxxx"
        />
        <FieldError message={state.fieldErrors?.phone} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <Button type="submit" isLoading={pending}>
        Send OTP
      </Button>
    </form>
  );
}

function SuccessBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      className="border-sage/40 bg-sage-l text-ink rounded-card border px-4 py-3 text-body-sm"
    >
      {message}
    </div>
  );
}

function OtpInput({ name }: { name: string }) {
  // 6 individual boxes that read like a single field; auto-advance per char.
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const [values, setValues] = useState<string[]>(["", "", "", "", "", ""]);

  function update(i: number, char: string) {
    const next = [...values];
    next[i] = char.replace(/[^0-9]/g, "").slice(0, 1);
    setValues(next);
    if (next[i] && i < 5) refs.current[i + 1]?.focus();
  }

  function onKeyDown(i: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !values[i] && i > 0) {
      refs.current[i - 1]?.focus();
    }
  }

  function onPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData
      .getData("text")
      .replace(/[^0-9]/g, "")
      .slice(0, 6);
    if (text.length === 6) {
      e.preventDefault();
      setValues(text.split(""));
      refs.current[5]?.focus();
    }
  }

  return (
    <div className="flex gap-2">
      <input type="hidden" name={name} value={values.join("")} />
      {values.map((v, i) => (
        <input
          key={`otp-${
            // biome-ignore lint/suspicious/noArrayIndexKey: positional digit cells, not list rows
            i
          }`}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={v}
          onChange={(e) => update(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={onPaste}
          inputMode="numeric"
          maxLength={1}
          aria-label={`Digit ${i + 1}`}
          className="border-mist focus:border-ink h-12 w-10 rounded-input border bg-paper text-center text-h3 font-mono outline-none transition-colors"
        />
      ))}
    </div>
  );
}
