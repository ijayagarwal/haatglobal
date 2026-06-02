"use client";

import { useActionState, useState } from "react";
import { RFQ_PAYMENT_TERMS } from "@/lib/rfq/constants";
import { type SubmitQuoteState, submitQuote } from "@/lib/rfq/quote-submit";

export type QuoteFormDefaults = {
  unitPriceUsd: string;
  moq: string;
  leadTimeDays: string;
  validityDays: string;
  paymentTerms: string[];
  certificationsHeld: string[];
  notes: string;
  attachmentUrls: string[];
};

const EMPTY_DEFAULTS: QuoteFormDefaults = {
  unitPriceUsd: "",
  moq: "",
  leadTimeDays: "",
  validityDays: "30",
  paymentTerms: [],
  certificationsHeld: [],
  notes: "",
  attachmentUrls: [],
};

export function QuoteForm({
  rfqId,
  requiredCertifications = [],
  defaults = EMPTY_DEFAULTS,
  isResubmit = false,
}: {
  rfqId: string;
  requiredCertifications?: string[];
  defaults?: QuoteFormDefaults;
  isResubmit?: boolean;
}) {
  const [state, action, pending] = useActionState<SubmitQuoteState | undefined, FormData>(
    submitQuote,
    undefined,
  );
  const [attachmentSlots, setAttachmentSlots] = useState<number>(
    Math.max(1, defaults.attachmentUrls.length),
  );

  return (
    <form action={action} className="flex flex-col gap-6">
      <input type="hidden" name="rfqId" value={rfqId} />

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Unit price (USD)
          </span>
          <input
            type="text"
            name="unitPriceUsd"
            required
            inputMode="decimal"
            defaultValue={defaults.unitPriceUsd}
            placeholder="e.g. 1.85"
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>

        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">MOQ</span>
          <input
            type="number"
            name="moq"
            required
            min={1}
            defaultValue={defaults.moq}
            placeholder="e.g. 500"
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>

        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Lead time (days)
          </span>
          <input
            type="number"
            name="leadTimeDays"
            required
            min={1}
            max={365}
            defaultValue={defaults.leadTimeDays}
            placeholder="e.g. 21"
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>

        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Validity (days)
          </span>
          <input
            type="number"
            name="validityDays"
            required
            min={1}
            max={180}
            defaultValue={defaults.validityDays}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <fieldset>
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Payment terms you'll accept
        </legend>
        <div className="flex flex-wrap gap-2">
          {RFQ_PAYMENT_TERMS.map((term) => {
            const checked = defaults.paymentTerms.includes(term.value);
            return (
              <label
                key={term.value}
                className="border-mist bg-paper hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper text-body-sm inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 transition-colors"
              >
                <input
                  type="checkbox"
                  name="paymentTerms"
                  value={term.value}
                  defaultChecked={checked}
                  className="sr-only"
                />
                {term.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      {requiredCertifications.length > 0 && (
        <fieldset>
          <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
            Certifications you hold (the buyer asked for these)
          </legend>
          <div className="flex flex-wrap gap-2">
            {requiredCertifications.map((cert) => {
              const checked = defaults.certificationsHeld.includes(cert);
              return (
                <label
                  key={cert}
                  className="border-mist bg-paper hover:border-ink has-[:checked]:border-sage has-[:checked]:bg-sage has-[:checked]:text-paper text-body-sm inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 transition-colors"
                >
                  <input
                    type="checkbox"
                    name="certificationsHeld"
                    value={cert}
                    defaultChecked={checked}
                    className="sr-only"
                  />
                  {cert}
                </label>
              );
            })}
          </div>
          <p className="text-caption text-stone mt-2">
            Only tick what you can prove on inspection. Buyers filter on "Meets all certs".
          </p>
        </fieldset>
      )}

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Notes <span className="text-stone/60 normal-case">(optional)</span>
        </span>
        <textarea
          name="notes"
          rows={4}
          maxLength={2_000}
          defaultValue={defaults.notes}
          placeholder="Anything the buyer should know — production capacity, certifications you carry, prior export references, etc."
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <fieldset>
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Attachments <span className="text-stone/60 normal-case">(public URLs · up to 5)</span>
        </legend>
        <div className="flex flex-col gap-2">
          {Array.from({ length: attachmentSlots }).map((_, i) => (
            <input
              // biome-ignore lint/suspicious/noArrayIndexKey: positional input slots, never reordered
              key={i}
              type="url"
              name="attachmentUrls"
              defaultValue={defaults.attachmentUrls[i] ?? ""}
              placeholder="https://"
              className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
            />
          ))}
          {attachmentSlots < 5 && (
            <button
              type="button"
              onClick={() => setAttachmentSlots((n) => n + 1)}
              className="text-body-sm text-stone hover:text-ink self-start underline-offset-4 hover:underline"
            >
              + Add another
            </button>
          )}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-6 py-3 text-body-sm font-medium transition-colors"
        >
          {pending ? "Sending…" : isResubmit ? "Update quote" : "Submit quote"}
        </button>
        {state?.message && (
          <p
            className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}
            role={state.ok ? "status" : "alert"}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
