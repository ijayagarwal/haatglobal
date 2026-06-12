"use client";

/**
 * Side-by-side review surface — Design System §10 S-03.
 *
 * Left: live preview (hero photo + title + description excerpt + price).
 * Right: editable form with every persisted field, plus a small AI hint
 * row that shows the original USD price band so the seller has context
 * when they tweak the INR figure.
 *
 * Two submit buttons:
 *   • Save changes   → stays on the page, posts via the local action.
 *   • Publish        → redirects to /seller/listings on success, but is
 *                       hard-disabled when restrictedGoodsFlag is true.
 *
 * Both buttons share the same form. We use formAction= so each click
 * targets the right action — that's the React 19 / Next 16 pattern.
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { formatCurrency } from "@/lib/i18n/format";
import {
  type ListingEditState,
  publishListing,
  saveListingEdits,
} from "@/lib/seller/listing-publish";

const initial: ListingEditState = { ok: false };

export type ListingReviewDefaults = {
  productId: string;
  titleEn: string;
  descriptionEn: string;
  hsCode: string;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  /** RUPEES (major units) — the page converts from the paise the DB stores. */
  basePriceInr: number;
  categorySlug?: string;
  /** Product-level stock; null = not set yet. */
  stockQty?: number | null;
  madeToOrder?: boolean;
  /** True when the product has variants — they carry their own stock, so
   *  the product-level availability section hides. */
  hasVariants?: boolean;
  priceMinUsd?: number;
  priceMaxUsd?: number;
  searchTags?: string[];
};

export type CategoryOption = { slug: string; nameEn: string };

export function ListingReviewForm({
  defaults,
  heroPhotoUrl,
  restricted,
  categories = [],
}: {
  defaults: ListingReviewDefaults;
  heroPhotoUrl: string | null;
  restricted: boolean;
  /** Active categories for the picker; empty array hides the field. */
  categories?: CategoryOption[];
}) {
  const [state, setState] = useState<ListingEditState>(initial);
  const [pending, startTransition] = useTransition();

  // Mirror the editable fields locally so the live preview can reflect
  // typing without a round-trip. The form still POSTs the canonical values
  // to the server actions on submit.
  const [title, setTitle] = useState(defaults.titleEn);
  const [description, setDescription] = useState(defaults.descriptionEn);
  const [priceInr, setPriceInr] = useState(defaults.basePriceInr);
  const [availability, setAvailability] = useState<"stock" | "made_to_order">(
    defaults.madeToOrder ? "made_to_order" : "stock",
  );

  function onSubmitSave(formData: FormData) {
    startTransition(async () => {
      setState(await saveListingEdits(initial, formData));
    });
  }

  function onSubmitPublish(formData: FormData) {
    startTransition(async () => {
      const next = await publishListing(initial, formData);
      // publishListing redirects on success — only failures land here.
      setState(next);
    });
  }

  return (
    <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="md:sticky md:top-6 md:self-start">
        <div className="bg-paper border-mist rounded-card overflow-hidden border">
          <div className="border-mist bg-bone-d aspect-[4/5] border-b">
            {heroPhotoUrl ? (
              // biome-ignore lint/performance/noImgElement: Supabase Storage public URL, Next/Image needs remote pattern wiring (P6)
              <img
                src={heroPhotoUrl}
                alt=""
                className="h-full w-full object-cover"
                loading="eager"
              />
            ) : (
              <div className="text-stone flex h-full items-center justify-center text-caption">
                No hero photo
              </div>
            )}
          </div>
          <div className="p-5">
            <p className="text-label text-stone uppercase tracking-[1.5px] mb-1">Preview</p>
            <h2 className="font-serif text-h3 leading-tight text-ink mb-3">
              {title || "Untitled"}
            </h2>
            <p className="text-body-sm text-stone leading-relaxed mb-4 line-clamp-5">
              {description || "—"}
            </p>
            <p className="font-serif text-[28px] leading-none text-ink">
              {formatCurrency(priceInr, "INR", { hideDecimals: true })}
            </p>
            <p className="text-caption text-stone mt-1">
              Buyers see shipping + duties already included on the storefront.
            </p>
          </div>
        </div>
      </aside>

      <form className="flex flex-col gap-5" noValidate>
        <input type="hidden" name="productId" value={defaults.productId} />

        <div>
          <Label htmlFor="titleEn" required>
            Title
          </Label>
          <Input
            id="titleEn"
            name="titleEn"
            defaultValue={defaults.titleEn}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
          />
          <FieldError message={state.fieldErrors?.titleEn} />
        </div>

        <div>
          <Label htmlFor="descriptionEn" required>
            Description
          </Label>
          <Textarea
            id="descriptionEn"
            name="descriptionEn"
            defaultValue={defaults.descriptionEn}
            onChange={(e) => setDescription(e.target.value)}
            rows={7}
            maxLength={2000}
          />
          <FieldError message={state.fieldErrors?.descriptionEn} />
        </div>

        {categories.length > 0 && (
          <div>
            <Label htmlFor="categorySlug" required>
              Category
            </Label>
            <select
              id="categorySlug"
              name="categorySlug"
              defaultValue={defaults.categorySlug ?? ""}
              className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
            >
              <option value="" disabled>
                Pick a category…
              </option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.nameEn}
                </option>
              ))}
            </select>
            <FieldError message={state.fieldErrors?.categorySlug} />
          </div>
        )}

        <div>
          <Label htmlFor="basePriceInr" required>
            Price (INR)
          </Label>
          <Input
            id="basePriceInr"
            name="basePriceInr"
            type="number"
            inputMode="numeric"
            min={1}
            defaultValue={defaults.basePriceInr}
            onChange={(e) => setPriceInr(Number(e.target.value) || 0)}
            className="font-mono"
          />
          {defaults.priceMinUsd && defaults.priceMaxUsd ? (
            <FieldHint>
              AI suggested ${defaults.priceMinUsd}-${defaults.priceMaxUsd} USD as a tasteful
              starting band.
            </FieldHint>
          ) : (
            <FieldHint>
              You'll see this in INR; buyers see the all-inclusive price in their currency.
            </FieldHint>
          )}
          <FieldError message={state.fieldErrors?.basePriceInr} />
        </div>

        {/* Availability — hidden when variants exist (they carry their own
            per-variant stock in the Variants & inventory section below). */}
        {!defaults.hasVariants && (
          <fieldset className="border-mist rounded-xs border p-4">
            <legend className="text-label text-stone px-1 uppercase tracking-[1.5px]">
              Availability
            </legend>
            <div className="flex flex-col gap-3">
              <label className="text-body text-ink flex cursor-pointer items-start gap-2.5">
                <input
                  type="radio"
                  name="availability"
                  value="stock"
                  checked={availability === "stock"}
                  onChange={() => setAvailability("stock")}
                  className="mt-1"
                />
                <span>
                  Ready stock
                  <span className="text-body-sm text-stone block">
                    You have finished pieces on the shelf, ready to pack.
                  </span>
                </span>
              </label>
              {availability === "stock" && (
                <div className="ms-7 max-w-[200px]">
                  <Label htmlFor="stockQty" required>
                    Quantity in stock
                  </Label>
                  <Input
                    id="stockQty"
                    name="stockQty"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    defaultValue={defaults.stockQty ?? ""}
                    placeholder="e.g. 12"
                    className="font-mono"
                  />
                  <FieldError message={state.fieldErrors?.stockQty} />
                </div>
              )}
              <label className="text-body text-ink flex cursor-pointer items-start gap-2.5">
                <input
                  type="radio"
                  name="availability"
                  value="made_to_order"
                  checked={availability === "made_to_order"}
                  onChange={() => setAvailability("made_to_order")}
                  className="mt-1"
                />
                <span>
                  Made to order
                  <span className="text-body-sm text-stone block">
                    Each piece is crafted after the order lands — no stock limit.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <Label htmlFor="hsCode" required>
              HS code
            </Label>
            <Input
              id="hsCode"
              name="hsCode"
              defaultValue={defaults.hsCode}
              maxLength={8}
              className="font-mono"
            />
            <FieldError message={state.fieldErrors?.hsCode} />
          </div>
          <div>
            <Label htmlFor="weightG" required>
              Weight (g)
            </Label>
            <Input
              id="weightG"
              name="weightG"
              type="number"
              inputMode="numeric"
              defaultValue={defaults.weightG}
              min={1}
            />
            <FieldError message={state.fieldErrors?.weightG} />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <Label htmlFor="lengthCm" required>
              L (cm)
            </Label>
            <Input
              id="lengthCm"
              name="lengthCm"
              type="number"
              inputMode="decimal"
              step="0.1"
              defaultValue={defaults.lengthCm}
              min={0.1}
            />
            <FieldError message={state.fieldErrors?.lengthCm} />
          </div>
          <div>
            <Label htmlFor="widthCm" required>
              W (cm)
            </Label>
            <Input
              id="widthCm"
              name="widthCm"
              type="number"
              inputMode="decimal"
              step="0.1"
              defaultValue={defaults.widthCm}
              min={0.1}
            />
            <FieldError message={state.fieldErrors?.widthCm} />
          </div>
          <div>
            <Label htmlFor="heightCm" required>
              H (cm)
            </Label>
            <Input
              id="heightCm"
              name="heightCm"
              type="number"
              inputMode="decimal"
              step="0.1"
              defaultValue={defaults.heightCm}
              min={0.1}
            />
            <FieldError message={state.fieldErrors?.heightCm} />
          </div>
        </div>

        {state.message && (
          <p
            role={state.ok ? "status" : "alert"}
            className={`text-caption ${state.ok ? "text-sage" : "text-brick"}`}
          >
            {state.message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button type="submit" variant="secondary" isLoading={pending} formAction={onSubmitSave}>
            Save changes
          </Button>
          <Button
            type="submit"
            size="lg"
            isLoading={pending}
            disabled={restricted}
            formAction={onSubmitPublish}
          >
            {restricted ? "Awaiting review" : "Publish listing"}
          </Button>
        </div>

        {defaults.searchTags && defaults.searchTags.length > 0 && (
          <div className="border-mist mt-6 border-t pt-4">
            <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
              Search tags the AI suggested
            </p>
            <ul className="flex flex-wrap gap-2">
              {defaults.searchTags.map((t) => (
                <li
                  key={t}
                  className="border-mist text-caption text-stone bg-bone-d rounded-pill border px-2.5 py-1"
                >
                  {t}
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </div>
  );
}
