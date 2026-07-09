"use client";

/**
 * Category step — AI suggestion banner + 12-icon grid.
 *
 * The AI call (Haiku 4.5) runs as a server action invoked from inside a
 * useTransition the first time the component mounts. While it's pending we
 * show a quiet stone hint, on result we paint a sage banner with the
 * suggestion + reason and pre-select the radio. The seller can override
 * any time — picking a different category clears the AI suggestion banner.
 */

import { Sparkle } from "@phosphor-icons/react/dist/ssr";
import { useEffect, useRef, useState, useTransition } from "react";
import { CategoryGrid, type CategoryOption } from "@/components/seller/CategoryGrid";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import {
  type CategorySuggestionResult,
  type ListingActionState,
  saveProductCategory,
  suggestProductCategory,
} from "@/lib/seller/listing-actions";
import { AI_LISTING_UNDER_MAINTENANCE } from "@/lib/seller/listing-maintenance";
import { CUSTOM_CATEGORY_SLUG } from "@/lib/seller/listing-schemas";

const initial: ListingActionState = { ok: false };

export function CategoryStepForm({
  productId,
  options,
  defaultSlug,
  defaultCustomCategory = null,
  initialSuggestion,
}: {
  productId: string;
  options: CategoryOption[];
  defaultSlug: string | null;
  /** Free-text category already saved on the draft (custom path). */
  defaultCustomCategory?: string | null;
  initialSuggestion: CategorySuggestionResult | null;
}) {
  const [state, setState] = useState<ListingActionState>(initial);
  const [pending, startTransition] = useTransition();
  // While the AI is under maintenance, never fire the suggestion call — the
  // seller just gets the plain picker with no banner.
  const [suggesting, setSuggesting] = useState<boolean>(
    initialSuggestion === null && !AI_LISTING_UNDER_MAINTENANCE,
  );
  const [suggestion, setSuggestion] = useState<CategorySuggestionResult | null>(initialSuggestion);
  const requested = useRef(initialSuggestion !== null || AI_LISTING_UNDER_MAINTENANCE);
  // "Other" reveals a free-text field. Default on when the draft already
  // has a custom name and no curated category.
  const [isOther, setIsOther] = useState(Boolean(defaultCustomCategory) && !defaultSlug);

  // Lazy-fetch a suggestion on mount if the server didn't pre-warm one.
  useEffect(() => {
    if (requested.current) return;
    requested.current = true;
    setSuggesting(true);
    void suggestProductCategory(productId).then((res) => {
      setSuggestion(res);
      setSuggesting(false);
    });
  }, [productId]);

  const suggestedSlug = suggestion?.ok && suggestion.confidence >= 0.4 ? suggestion.slug : null;
  const initialSelectedSlug = defaultSlug ?? suggestedSlug ?? null;

  return (
    <div className="flex flex-col gap-6">
      <SuggestionBanner suggesting={suggesting} suggestion={suggestion} />

      <form
        action={(fd) =>
          startTransition(async () => {
            const next = await saveProductCategory(initial, fd);
            setState(next);
          })
        }
        onChange={(e) => {
          const target = e.target;
          if (
            target instanceof HTMLInputElement &&
            target.name === "categorySlug" &&
            target.type === "radio"
          ) {
            setIsOther(target.value === CUSTOM_CATEGORY_SLUG);
          }
        }}
        className="flex flex-col gap-6"
        noValidate
      >
        <input type="hidden" name="productId" value={productId} />
        <CategoryGrid
          name="categorySlug"
          options={options}
          defaultValue={isOther ? null : initialSelectedSlug}
          required
        />

        {/* "Other" — same radio group as the grid; reveals a free-text
            field so crafts outside the curated list (tech gadgets,
            hardware, …) still have a home. */}
        <label className="border-mist hover:border-stone has-[:checked]:border-ink has-[:checked]:bg-bone-d text-ink flex cursor-pointer items-start gap-2.5 rounded-card border p-4 transition-colors">
          <input
            type="radio"
            name="categorySlug"
            value={CUSTOM_CATEGORY_SLUG}
            defaultChecked={isOther}
            className="mt-1"
          />
          <span>
            Other — my craft isn't listed
            <span className="text-body-sm text-stone block">
              Tell buyers exactly what it is; we'll group it under More crafts.
            </span>
          </span>
        </label>

        {isOther && (
          <div className="max-w-md">
            <Label htmlFor="customCategory" required>
              Name your category
            </Label>
            <Input
              id="customCategory"
              name="customCategory"
              defaultValue={defaultCustomCategory ?? ""}
              placeholder="e.g. Tech gadgets, Hardware, Leather goods"
              maxLength={60}
            />
            <FieldError message={state.fieldErrors?.customCategory} />
            <FieldHint>India's catalogue is wide — your exact words help buyers find it.</FieldHint>
          </div>
        )}

        <FieldError message={state.fieldErrors?.categorySlug} />

        {state.message && !state.ok && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}

        <div className="flex items-center justify-between">
          <span />
          <Button type="submit" size="lg" isLoading={pending}>
            Continue
          </Button>
        </div>
      </form>
    </div>
  );
}

function SuggestionBanner({
  suggesting,
  suggestion,
}: {
  suggesting: boolean;
  suggestion: CategorySuggestionResult | null;
}) {
  if (suggesting) {
    return (
      <div className="border-mist bg-bone-d rounded-card flex items-start gap-3 border p-4">
        <Sparkle size={20} weight="light" className="text-stone shrink-0 mt-0.5" />
        <p className="text-body-sm text-stone">Asking the AI which category fits best…</p>
      </div>
    );
  }

  if (!suggestion) return null;

  if (!suggestion.ok) {
    return (
      <div className="border-mist bg-bone-d rounded-card flex items-start gap-3 border p-4">
        <Sparkle size={20} weight="light" className="text-stone shrink-0 mt-0.5" />
        <p className="text-body-sm text-stone">
          AI couldn't suggest a category right now — pick the one that fits.
          <span className="text-caption block opacity-70">{suggestion.message}</span>
        </p>
      </div>
    );
  }

  const confidencePct = Math.round(suggestion.confidence * 100);
  const low = suggestion.confidence < 0.4;

  return (
    <div
      className={`rounded-card flex items-start gap-3 border p-4 ${
        low ? "border-amber/40 bg-amber-l/30" : "border-sage/40 bg-sage-l"
      }`}
    >
      <Sparkle
        size={20}
        weight="fill"
        className={low ? "text-amber shrink-0 mt-0.5" : "text-sage shrink-0 mt-0.5"}
      />
      <div className="text-body-sm text-ink">
        <p>
          <strong>AI suggestion:</strong> {suggestion.slug.replace(/-/g, " ")} ({confidencePct}%
          confidence) — pre-selected below.
        </p>
        <p className="text-caption text-stone mt-1">{suggestion.reason}</p>
        {low && (
          <p className="text-caption text-stone mt-1 italic">
            Low confidence — definitely override if it's wrong.
          </p>
        )}
      </div>
    </div>
  );
}
