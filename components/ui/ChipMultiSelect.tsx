"use client";

/**
 * <ChipMultiSelect /> — pill-style multi-select used wherever a small,
 * known set of options needs to be picked. Currently: languages_spoken on
 * the seller business basics form. Future: filter facets on category /
 * search pages (P3.C003), seller-side filters (P2.C082).
 *
 * Built on native <input type="checkbox"> inside each <label>; checkbox is
 * visually hidden but tracked by the form. Tailwind 4's `has-[:checked]`
 * pseudo-class paints the selected look. No React state — selection lives
 * in the DOM, the form posts each checked value under the same `name`.
 */

import { cn } from "@/lib/utils";

export type ChipOption = {
  value: string;
  label: string;
};

export function ChipMultiSelect({
  name,
  options,
  defaultValue,
  ariaErrormessage,
}: {
  name: string;
  options: ChipOption[];
  defaultValue?: string[];
  ariaErrormessage?: string;
}) {
  const initial = new Set(defaultValue ?? []);
  return (
    <fieldset
      aria-errormessage={ariaErrormessage}
      aria-invalid={ariaErrormessage ? true : undefined}
    >
      <legend className="sr-only">{name}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => (
          <label
            key={opt.value}
            className={cn(
              "cursor-pointer rounded-pill border px-3 py-1.5 text-body-sm transition-colors",
              "border-ink/20 text-ink hover:border-ink/60",
              "has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink/30 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bone",
            )}
          >
            <input
              type="checkbox"
              name={name}
              value={opt.value}
              defaultChecked={initial.has(opt.value)}
              className="sr-only"
            />
            {opt.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
