"use client";

/**
 * <CategoryGrid /> — single-select visual grid for the seller's primary
 * category. Spec §10 S-01 / §7.1 Step 2.
 *
 * Built on a native <fieldset> + <input type="radio">, with each radio
 * visually hidden inside its <label>. Labels carry the click target +
 * the icon + the name. This means selection state lives in the DOM (works
 * without JS), each cell announces correctly to a screen reader, and the
 * form posts the chosen slug under `categoryPrimary`.
 *
 * Visual state uses Tailwind 4's `has-[:checked]` so the selected look
 * follows the radio without React state — no flicker on re-render, and the
 * server-side defaultValue paints correctly on first render.
 */

import {
  Coffee,
  Diamond,
  DotsThreeOutline,
  Drop,
  Handbag,
  House,
  Leaf,
  Notebook,
  PaintBrush,
  Pepper,
  ShirtFolded,
  TreeEvergreen,
  TShirt,
} from "@phosphor-icons/react";
import { OTHER_CATEGORY_SENTINEL } from "@/lib/seller/schemas";
import { cn } from "@/lib/utils";

type IconCmp = React.ComponentType<{ size?: number; weight?: "thin" | "light" | "regular" }>;

const ICONS: Record<string, IconCmp> = {
  "handwoven-textiles": ShirtFolded,
  "heritage-home": House,
  "spice-flavour": Pepper,
  jewellery: Diamond,
  apparel: TShirt,
  "art-craft": PaintBrush,
  wellness: Leaf,
  "tea-coffee": Coffee,
  "leather-bags": Handbag,
  "wood-stone": TreeEvergreen,
  "metal-ware": Drop,
  "paper-stationery": Notebook,
};

export type CategoryOption = {
  slug: string;
  nameEn: string;
};

export function CategoryGrid({
  name = "categoryPrimary",
  options,
  defaultValue,
  required,
  ariaErrormessage,
  includeOther = false,
}: {
  name?: string;
  options: CategoryOption[];
  defaultValue?: string | null;
  required?: boolean;
  ariaErrormessage?: string;
  /** Append an "Other — not listed" tile (value = OTHER_CATEGORY_SENTINEL). */
  includeOther?: boolean;
}) {
  return (
    <fieldset
      aria-errormessage={ariaErrormessage}
      aria-invalid={ariaErrormessage ? true : undefined}
    >
      <legend className="sr-only">Primary category</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
        {options.map((opt) => {
          const Icon = ICONS[opt.slug];
          return (
            <label
              key={opt.slug}
              className={cn(
                "group flex cursor-pointer flex-col items-center gap-2 rounded-card border px-3 py-4 text-center transition-colors",
                "border-mist text-stone hover:border-stone hover:text-ink",
                "has-[:checked]:border-ink has-[:checked]:bg-bone-d has-[:checked]:text-ink",
                "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink/30 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bone",
              )}
            >
              <input
                type="radio"
                name={name}
                value={opt.slug}
                defaultChecked={defaultValue === opt.slug}
                required={required}
                className="sr-only"
              />
              {Icon ? (
                <Icon size={28} weight="light" />
              ) : (
                <span className="bg-mist h-7 w-7 rounded-full" aria-hidden="true" />
              )}
              <span className="text-body-sm leading-tight">{opt.nameEn}</span>
            </label>
          );
        })}
        {includeOther && (
          <label
            className={cn(
              "group flex cursor-pointer flex-col items-center gap-2 rounded-card border px-3 py-4 text-center transition-colors",
              "border-mist text-stone hover:border-stone hover:text-ink",
              "has-[:checked]:border-ink has-[:checked]:bg-bone-d has-[:checked]:text-ink",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink/30 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bone",
            )}
          >
            <input
              type="radio"
              name={name}
              value={OTHER_CATEGORY_SENTINEL}
              defaultChecked={defaultValue === OTHER_CATEGORY_SENTINEL}
              required={required}
              className="sr-only"
            />
            <DotsThreeOutline size={28} weight="light" />
            <span className="text-body-sm leading-tight">Other</span>
          </label>
        )}
      </div>
    </fieldset>
  );
}
