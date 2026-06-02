"use client";

import { useActionState, useState } from "react";
import { type OnboardingState, saveOnboarding } from "@/lib/b2b/onboarding";
import type { B2BSourcingInterests } from "@/lib/db/schema";

const QUANTITY_OPTIONS: Array<{
  value: B2BSourcingInterests["typicalQuantityBand"];
  label: string;
  hint: string;
}> = [
  { value: "small", label: "Small", hint: "10-100 units / order" },
  { value: "medium", label: "Medium", hint: "100-1,000 units / order" },
  { value: "large", label: "Large", hint: "1,000-10,000 units / order" },
  { value: "container", label: "Container", hint: "10,000+ units / FCL" },
];

const COMMON_TARGET_MARKETS: Array<[string, string]> = [
  ["US", "United States"],
  ["GB", "United Kingdom"],
  ["DE", "Germany"],
  ["FR", "France"],
  ["AE", "United Arab Emirates"],
  ["SG", "Singapore"],
  ["CA", "Canada"],
  ["AU", "Australia"],
  ["JP", "Japan"],
  ["NL", "Netherlands"],
  ["ES", "Spain"],
  ["IT", "Italy"],
];

export function OnboardingWizard({
  availableCategories,
  existing,
}: {
  availableCategories: Array<{ slug: string; label: string }>;
  existing: B2BSourcingInterests | null;
}) {
  const [categories, setCategories] = useState<string[]>(existing?.categories ?? []);
  const [quantity, setQuantity] = useState<B2BSourcingInterests["typicalQuantityBand"]>(
    existing?.typicalQuantityBand ?? "medium",
  );
  const [markets, setMarkets] = useState<string[]>(existing?.targetMarkets ?? []);
  const [state, action, pending] = useActionState<OnboardingState | undefined, FormData>(
    saveOnboarding,
    undefined,
  );

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  return (
    <form action={action} className="flex flex-col gap-8">
      {categories.map((c) => (
        <input key={c} type="hidden" name="categories" value={c} />
      ))}
      {markets.map((m) => (
        <input key={m} type="hidden" name="targetMarkets" value={m} />
      ))}
      <input type="hidden" name="typicalQuantityBand" value={quantity} />

      {/* Q1 — categories */}
      <fieldset>
        <legend className="text-label text-stone mb-3 block uppercase tracking-[1.5px]">
          Categories you source
        </legend>
        <div className="flex flex-wrap gap-2">
          {availableCategories.map((cat) => {
            const active = categories.includes(cat.slug);
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setCategories((prev) => toggle(prev, cat.slug))}
                className={
                  active
                    ? "bg-indigo text-paper rounded-pill px-3 py-1.5 text-body-sm"
                    : "border-mist text-ink hover:border-indigo rounded-pill border px-3 py-1.5 text-body-sm transition-colors"
                }
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Q2 — quantity band */}
      <fieldset>
        <legend className="text-label text-stone mb-3 block uppercase tracking-[1.5px]">
          Typical order quantity
        </legend>
        <div className="grid gap-2 md:grid-cols-2">
          {QUANTITY_OPTIONS.map((opt) => {
            const active = quantity === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setQuantity(opt.value)}
                className={`flex flex-col items-start gap-1 rounded-card border p-3 text-start transition-colors ${
                  active
                    ? "border-indigo bg-indigo-l/30"
                    : "border-mist hover:border-indigo bg-paper"
                }`}
              >
                <span className="text-body text-ink font-medium">{opt.label}</span>
                <span className="text-caption text-stone">{opt.hint}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Q3 — target markets */}
      <fieldset>
        <legend className="text-label text-stone mb-3 block uppercase tracking-[1.5px]">
          Countries you sell into
        </legend>
        <div className="flex flex-wrap gap-2">
          {COMMON_TARGET_MARKETS.map(([code, label]) => {
            const active = markets.includes(code);
            return (
              <button
                key={code}
                type="button"
                onClick={() => setMarkets((prev) => toggle(prev, code))}
                className={
                  active
                    ? "bg-indigo text-paper rounded-pill px-3 py-1.5 text-body-sm"
                    : "border-mist text-ink hover:border-indigo rounded-pill border px-3 py-1.5 text-body-sm transition-colors"
                }
              >
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>

      <label className="text-body-sm text-stone block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Anything else
          <span className="text-stone/60 ms-1 normal-case">(optional)</span>
        </span>
        <textarea
          name="notes"
          rows={3}
          maxLength={1_000}
          defaultValue={existing?.notes ?? ""}
          placeholder="Certifications you require, lead-time constraints, prior India sourcing experience…"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <button
        type="submit"
        disabled={pending || categories.length === 0 || markets.length === 0}
        className="bg-indigo text-paper hover:bg-indigo/90 disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card px-6 py-3 text-body-sm font-medium transition-colors"
      >
        {pending ? "Saving…" : "Finish setup"}
      </button>

      {state?.message && !state.ok && (
        <p className="text-madder text-body-sm" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
