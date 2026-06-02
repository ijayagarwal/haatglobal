"use client";

import { useActionState, useState } from "react";
import {
  RFQ_CERTIFICATIONS,
  RFQ_COMMON_DESTINATIONS,
  RFQ_MATERIALS,
  RFQ_PAYMENT_TERMS,
} from "@/lib/rfq/constants";
import { type SubmitRfqState, submitRfq } from "@/lib/rfq/submit";

/**
 * RFQ submission form — Plan P5.C022-024.
 *
 * Four sections, one submit. Chips for materials + certifications +
 * payment terms keep the form tactile + the matcher's vocabulary
 * constrained.
 */
export function RfqForm({ categories }: { categories: Array<{ slug: string; label: string }> }) {
  const [materials, setMaterials] = useState<string[]>([]);
  const [certifications, setCertifications] = useState<string[]>([]);
  const [paymentTerms, setPaymentTerms] = useState<string[]>([]);
  const [referenceUrls, setReferenceUrls] = useState<string[]>([""]);
  const [state, action, pending] = useActionState<SubmitRfqState | undefined, FormData>(
    submitRfq,
    undefined,
  );

  const toggle = (list: string[], value: string) =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

  return (
    <form action={action} className="flex flex-col gap-10">
      {materials.map((m) => (
        <input key={`mat-${m}`} type="hidden" name="materials" value={m} />
      ))}
      {certifications.map((c) => (
        <input key={`cert-${c}`} type="hidden" name="certifications" value={c} />
      ))}
      {paymentTerms.map((p) => (
        <input key={`pay-${p}`} type="hidden" name="paymentTerms" value={p} />
      ))}

      {/* ---------------- Section 1 ---------------- */}
      <Section number={1} title="What you need">
        <Field label="Category" required>
          <select
            name="categorySlug"
            required
            defaultValue=""
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          >
            <option value="" disabled>
              Pick a category
            </option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Specs"
          required
          hint="Material, dimensions, finish, target use, anything else sellers should know."
        >
          <textarea
            name="specs"
            required
            minLength={20}
            maxLength={4_000}
            rows={5}
            placeholder="e.g. Cotton dishcloth, 30×30cm, GSM 180, undyed natural — packed 50 per master carton."
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </Field>

        <Field
          label="Reference images"
          hint="Paste public URLs (drag-and-drop upload lands soon). Up to 5."
        >
          <div className="flex flex-col gap-2">
            {referenceUrls.map((url, i) => (
              <input
                // biome-ignore lint/suspicious/noArrayIndexKey: positional input slots, never reordered
                key={`ref-${i}`}
                type="url"
                name="referenceImageUrls"
                value={url}
                onChange={(e) =>
                  setReferenceUrls((prev) => prev.map((v, idx) => (idx === i ? e.target.value : v)))
                }
                placeholder="https://…"
                className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-3 py-2 outline-none"
              />
            ))}
            {referenceUrls.length < 5 && (
              <button
                type="button"
                onClick={() => setReferenceUrls((prev) => [...prev, ""])}
                className="text-caption text-indigo hover:text-ink self-start underline-offset-4 hover:underline"
              >
                + Add another
              </button>
            )}
          </div>
        </Field>

        <Field label="Materials">
          <ChipGroup
            options={RFQ_MATERIALS.map((m) => ({ value: m, label: m }))}
            selected={materials}
            onToggle={(v) => setMaterials((prev) => toggle(prev, v))}
          />
        </Field>
      </Section>

      {/* ---------------- Section 2 ---------------- */}
      <Section number={2} title="How much, by when">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Quantity" required>
            <input
              type="number"
              name="quantity"
              required
              min={1}
              max={1_000_000}
              placeholder="e.g. 5000"
              className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
            />
          </Field>

          <Field
            label="Target unit price (USD)"
            hint="Optional — let sellers come back with a number if you'd rather."
          >
            <input
              type="text"
              name="targetUnitPriceUsd"
              inputMode="decimal"
              pattern="[0-9]+(\.[0-9]{1,2})?"
              placeholder="$ per unit"
              className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
            />
          </Field>

          <Field label="Deadline" hint="When you need the first goods to land.">
            <input
              type="date"
              name="deadline"
              className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
            />
          </Field>

          <Field label="Destination country" required>
            <select
              name="destinationCountry"
              required
              defaultValue=""
              className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
            >
              <option value="" disabled>
                Pick a country
              </option>
              {RFQ_COMMON_DESTINATIONS.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Section>

      {/* ---------------- Section 3 ---------------- */}
      <Section number={3} title="Requirements">
        <Field
          label="Certifications"
          hint="Sellers see this as a hard filter — only matches if they hold the certs."
        >
          <ChipGroup
            options={RFQ_CERTIFICATIONS.map((c) => ({ value: c, label: c }))}
            selected={certifications}
            onToggle={(v) => setCertifications((prev) => toggle(prev, v))}
          />
        </Field>

        <Field label="Payment terms you'd accept">
          <ChipGroup
            options={RFQ_PAYMENT_TERMS.map((p) => ({ value: p.value, label: p.label }))}
            selected={paymentTerms}
            onToggle={(v) => setPaymentTerms((prev) => toggle(prev, v))}
          />
        </Field>

        <label className="text-body-sm text-ink flex items-center gap-3">
          <input type="checkbox" name="sampleRequested" className="accent-indigo" />
          <span>
            I want a <strong>$1 sample</strong> before committing — DHL Express, haat subsidised.
          </span>
        </label>
      </Section>

      {/* ---------------- Submit ---------------- */}
      <div className="border-mist border-t pt-6">
        <button
          type="submit"
          disabled={pending}
          className="bg-indigo text-paper hover:bg-indigo/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-8 py-3.5 text-body-sm font-medium transition-colors"
        >
          {pending ? "Sending to sellers…" : "Submit RFQ"}
        </button>
        <p className="text-caption text-stone mt-3">
          Quotes typically land within 48 hours. We email you when the first one arrives.
        </p>
        {state?.message && !state.ok && (
          <p className="text-madder text-body-sm mt-3" role="alert">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}

function Section({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <header className="border-mist mb-5 flex items-baseline gap-3 border-b pb-3">
        <span className="text-label text-indigo uppercase tracking-[1.5px]">Section {number}</span>
        <h2 className="font-serif text-h3">{title}</h2>
      </header>
      <div className="flex flex-col gap-5">{children}</div>
    </section>
  );
}

function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-label text-stone uppercase tracking-[1.5px]">
        {label}
        {required && <span className="text-madder ms-1">*</span>}
      </span>
      {children}
      {hint && <span className="text-caption text-stone">{hint}</span>}
    </div>
  );
}

function ChipGroup({
  options,
  selected,
  onToggle,
}: {
  options: Array<{ value: string; label: string }>;
  selected: string[];
  onToggle: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => {
        const active = selected.includes(o.value);
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onToggle(o.value)}
            className={
              active
                ? "bg-indigo text-paper rounded-pill px-3 py-1.5 text-body-sm capitalize"
                : "border-mist text-ink hover:border-indigo rounded-pill border px-3 py-1.5 text-body-sm capitalize transition-colors"
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
