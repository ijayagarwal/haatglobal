"use client";

/**
 * <VariantSelector /> — Design System v2 §B-02 / Spec §7.3 variant picker.
 *
 * Visual chips, never dropdowns. Each variant axis (colour, size, material,
 * weight — whatever lives in `attributes` jsonb on product_variants) renders
 * as a labelled chip row. Single-select per axis; selecting a chip for one
 * axis cascades — only variants that match the locked axes are still picked
 * from. A variant that has stock=0 or available=false renders as struck-
 * through "sold out" and is unclickable, so the buyer never picks a SKU
 * we can't fulfil.
 *
 * Returns the resolved variant (the row whose attributes match every locked
 * axis exactly) up to the parent via `onChange`, so <BuyActions /> can wire
 * the right id into the cart add + disable the CTA on sold-out.
 *
 * Empty case: products with zero variants don't render this component at
 * all — the parent decides based on the data. We never show "no options"
 * scaffolding.
 */

import { useMemo } from "react";

export type VariantOption = {
  id: string;
  label: string | null;
  attributes: Record<string, string> | null;
  priceDeltaInr: number | null;
  stock: number;
  available: boolean;
};

export type ResolvedVariant = VariantOption & { soldOut: boolean };

/**
 * Pure resolver — given the variant list and the buyer's current axis
 * selections, return the variant whose attributes match the selections
 * exactly (every selected axis present, value equal). Exported so the
 * parent's "Bring this home" enables only when a full match is reached.
 */
export function resolveVariant(
  variants: VariantOption[],
  selected: Record<string, string>,
): VariantOption | null {
  const axes = Object.keys(selected);
  if (axes.length === 0) return null;
  for (const v of variants) {
    if (!v.attributes) continue;
    const matches = axes.every((axis) => v.attributes?.[axis] === selected[axis]);
    if (matches) {
      // Every required axis must be set on the variant too — otherwise we'd
      // resolve a "Maroon" variant when the seller has Maroon × M and
      // Maroon × L SKUs and the buyer hasn't picked a size.
      const variantAxes = Object.keys(v.attributes);
      if (variantAxes.length === axes.length) return v;
    }
  }
  return null;
}

export function VariantSelector({
  variants,
  selected,
  onChange,
}: {
  variants: VariantOption[];
  selected: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  // Discover the axis list + values from the data. The seller picked these
  // when they created variants — we don't need any config to render them.
  const axes = useMemo(() => collectAxes(variants), [variants]);

  if (axes.length === 0) return null;

  return (
    <div className="mt-6 flex flex-col gap-5">
      {axes.map((axis) => (
        <fieldset key={axis.name}>
          <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
            {axis.name}
            {selected[axis.name] && (
              <span className="text-stone/70 normal-case tracking-normal">
                {" · "}
                <span className="text-ink">{selected[axis.name]}</span>
              </span>
            )}
          </legend>
          <ul className="flex flex-wrap gap-2">
            {axis.values.map((value) => {
              const soldOut = isAxisValueExhausted(variants, axis.name, value, selected);
              const isSelected = selected[axis.name] === value;
              return (
                <li key={value}>
                  <button
                    type="button"
                    disabled={soldOut}
                    onClick={() => onChange({ ...selected, [axis.name]: value })}
                    aria-pressed={isSelected}
                    className={chipClass(isSelected, soldOut)}
                  >
                    {value}
                    {soldOut && <span className="ms-1 text-caption text-stone/60">— sold out</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ))}
    </div>
  );
}

function chipClass(selected: boolean, soldOut: boolean): string {
  const base =
    "rounded-xs border px-3 py-1.5 text-body-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder";
  if (soldOut) {
    return `${base} border-mist bg-paper text-stone/50 line-through cursor-not-allowed`;
  }
  if (selected) {
    return `${base} border-ink bg-ink text-paper`;
  }
  return `${base} border-mist bg-paper text-ink hover:border-ink`;
}

function collectAxes(variants: VariantOption[]): Array<{ name: string; values: string[] }> {
  const map = new Map<string, Set<string>>();
  for (const v of variants) {
    if (!v.attributes) continue;
    for (const [k, val] of Object.entries(v.attributes)) {
      if (!map.has(k)) map.set(k, new Set());
      map.get(k)?.add(val);
    }
  }
  return Array.from(map.entries()).map(([name, values]) => ({
    name,
    values: Array.from(values),
  }));
}

/**
 * "Is every variant matching {axis: value} (under the currently locked
 * selections) sold out?" — we use this to grey out a chip when picking it
 * would land the buyer on a dead end. Locked selections are the other axes
 * the buyer has already picked (excluding the axis we're checking).
 */
function isAxisValueExhausted(
  variants: VariantOption[],
  axis: string,
  value: string,
  selected: Record<string, string>,
): boolean {
  const lockedKeys = Object.keys(selected).filter((k) => k !== axis);
  const matches = variants.filter((v) => {
    if (!v.attributes) return false;
    if (v.attributes[axis] !== value) return false;
    return lockedKeys.every((k) => v.attributes?.[k] === selected[k]);
  });
  if (matches.length === 0) return true;
  return matches.every((v) => !v.available || v.stock <= 0);
}
