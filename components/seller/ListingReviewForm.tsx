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

import { useEffect, useRef, useState, useTransition } from "react";
import { ProposeShelfInline } from "@/components/seller/ProposeShelfInline";
import { Button } from "@/components/ui/Button";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { PROPOSE_SUBCATEGORY_SLUG } from "@/lib/categories/proposal-schemas";
import { subcategoryRequiresSize } from "@/lib/categories/subcategories";
import { formatCurrency } from "@/lib/i18n/format";
import {
  DIMENSION_UNITS,
  type DimensionUnit,
  shippingGrams,
  WEIGHT_UNIT_LABELS,
  WEIGHT_UNITS,
  type WeightUnit,
} from "@/lib/listing/measurements";
import { listPriceFromSellerPrice } from "@/lib/pricing/markup";
import {
  autosaveListingDraft,
  type ListingEditState,
  publishListing,
  saveListingEdits,
} from "@/lib/seller/listing-publish";
import { CUSTOM_CATEGORY_SLUG } from "@/lib/seller/listing-schemas";

const initial: ListingEditState = { ok: false };

export type ListingReviewDefaults = {
  productId: string;
  titleEn: string;
  descriptionEn: string;
  hsCode: string;
  /** Weight exactly as the seller measures it (decimals) + its unit. */
  weightValue: number;
  weightUnit: WeightUnit;
  /** Dimensions in the seller's unit (decimals) + that unit. */
  length: number;
  width: number;
  height: number;
  dimensionUnit: DimensionUnit;
  /** The SELLER'S price in RUPEES (major units) — what they receive per unit.
   *  The page converts from the paise the DB stores. */
  basePriceInr: number;
  categorySlug?: string;
  /** The shelf inside the category (lib/categories/subcategories.ts). */
  subcategorySlug?: string | null;
  /** Seller-named category (used when the curated picker has no fit). */
  customCategory?: string | null;
  /** Private note, seller-only. */
  sellerNote?: string | null;
  /** GI claim state: a region on file (pending or verified). */
  giClaimed?: boolean;
  giRegion?: string | null;
  /** True once an admin has verified the GI claim — brass stamp is live. */
  giVerified?: boolean;
  /** Bulk-RFQ opt-in + minimum quantity. */
  rfqEnabled?: boolean;
  rfqMinQty?: number | null;
  /** Wholesale-only — no single-item checkout. */
  bulkOnly?: boolean;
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
  markupBps,
  restricted,
  categories = [],
  shelvesByCategory = {},
}: {
  defaults: ListingReviewDefaults;
  heroPhotoUrl: string | null;
  /** haat's margin in basis points — drives the live "buyers see" figure. */
  markupBps: number;
  restricted: boolean;
  /** Active categories for the picker; empty array hides the field. */
  categories?: CategoryOption[];
  /**
   * category slug → its shelves, already merged server-side from the curated
   * config and the admin-approved rows. Passed in rather than imported so an
   * approved shelf shows up here without a deploy.
   */
  shelvesByCategory?: Record<string, Array<{ slug: string; label: string }>>;
}) {
  const [state, setState] = useState<ListingEditState>(initial);
  const [pending, startTransition] = useTransition();

  // Mirror the editable fields locally so the live preview can reflect
  // typing without a round-trip. The form still POSTs the canonical values
  // to the server actions on submit.
  const [title, setTitle] = useState(defaults.titleEn);
  const [description, setDescription] = useState(defaults.descriptionEn);
  const [priceInr, setPriceInr] = useState(defaults.basePriceInr);
  // Buyer-facing list price for the live preview — the same formula the
  // server uses on save (lib/pricing/markup.ts), in rupees.
  const listRupees = priceInr > 0 ? listPriceFromSellerPrice(priceInr * 100, markupBps) / 100 : 0;
  const marginLabel = `${markupBps / 100}%`;
  const [availability, setAvailability] = useState<"stock" | "made_to_order">(
    defaults.madeToOrder ? "made_to_order" : "stock",
  );
  // Category picker is controlled so the "Other" option can reveal the
  // free-text input. Default to the custom slug when a custom name is on
  // file but no curated category is set.
  const [category, setCategory] = useState<string>(
    defaults.categorySlug ?? (defaults.customCategory ? CUSTOM_CATEGORY_SLUG : ""),
  );
  const [subcategory, setSubcategory] = useState<string>(defaults.subcategorySlug ?? "");
  // Shelves come from the server merged (curated config + admin-approved
  // seller proposals) — the static map alone can't grow without a deploy.
  const shelves = category === CUSTOM_CATEGORY_SLUG ? [] : (shelvesByCategory[category] ?? []);
  const proposingShelf = subcategory === PROPOSE_SUBCATEGORY_SLUG;
  const [giClaimed, setGiClaimed] = useState<boolean>(Boolean(defaults.giClaimed));
  const [rfqEnabled, setRfqEnabled] = useState<boolean>(Boolean(defaults.rfqEnabled));
  const [bulkOnly, setBulkOnly] = useState<boolean>(Boolean(defaults.bulkOnly));
  // Weight mirrored so the hint can show the shipping grams it rounds to.
  const [weightValue, setWeightValue] = useState(String(defaults.weightValue || ""));
  const [weightUnit, setWeightUnit] = useState<WeightUnit>(defaults.weightUnit);
  const weightNum = Number(weightValue);
  const shipGrams =
    weightValue !== "" && Number.isFinite(weightNum) && weightNum > 0
      ? shippingGrams(weightNum, weightUnit)
      : 0;

  // Which button was pressed. A ref (not state) so the value is correct
  // synchronously inside the submit handler in the same click.
  const intentRef = useRef<"save" | "publish">("save");

  // Autosave — the draft-loss fix. As the seller edits, we debounce a
  // lenient background save so leaving the page never discards typed data
  // (photos already save on their own; text used to require a Save click).
  const formRef = useRef<HTMLFormElement>(null);
  const [autosave, setAutosave] = useState<"idle" | "saving" | "saved">("idle");
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function runAutosave() {
    const form = formRef.current;
    if (!form) return;
    setAutosave("saving");
    const fd = new FormData(form);
    void autosaveListingDraft({ savedAt: null }, fd).then((res) => {
      setAutosave(res.savedAt ? "saved" : "idle");
    });
  }

  function scheduleAutosave() {
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(runAutosave, 1200);
  }

  // Flush on unmount / tab hide so a fast navigation doesn't drop the last edit.
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-once listener; runAutosave reads live refs
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") runAutosave();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, []);

  // CRITICAL: we submit via onSubmit + preventDefault rather than the
  // `<button formAction={fn}>` pattern. React 19 auto-resets a form after an
  // action returns, which snapped every uncontrolled field (hs code, weight,
  // dimensions, stock, …) back to its default — so a single validation error
  // wiped everything the seller had typed. onSubmit + preventDefault keeps
  // the DOM untouched, so a failed save preserves the whole form.
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      if (intentRef.current === "publish") {
        // publishListing redirects on success — only failures land here.
        setState(await publishListing(initial, formData));
      } else {
        setState(await saveListingEdits(initial, formData));
      }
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
              {formatCurrency(listRupees, "INR", { hideDecimals: true })}
            </p>
            <p className="text-caption text-stone mt-1">
              What buyers see, converted to their currency; shipping + duties are itemised at their
              checkout. You receive{" "}
              <span className="text-ink font-medium">
                {formatCurrency(priceInr, "INR", { hideDecimals: true })}
              </span>
              .
            </p>
          </div>
        </div>
      </aside>

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        onInput={scheduleAutosave}
        className="flex flex-col gap-5"
        noValidate
      >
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
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                // A shelf belongs to one category — changing category resets it.
                setSubcategory("");
              }}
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
              <option value={CUSTOM_CATEGORY_SLUG}>Other — my craft isn't listed</option>
            </select>
            <FieldError message={state.fieldErrors?.categorySlug} />
            {category === CUSTOM_CATEGORY_SLUG && (
              <div className="mt-3">
                <Label htmlFor="customCategory" required>
                  Name your category
                </Label>
                <Input
                  id="customCategory"
                  name="customCategory"
                  defaultValue={defaults.customCategory ?? ""}
                  placeholder="e.g. Hand tools, Brassware, Leather goods"
                  maxLength={60}
                />
                <FieldError message={state.fieldErrors?.customCategory} />
                <FieldHint>
                  India's crafts run wide. Tell buyers exactly what this is — we'll group it under
                  More crafts.
                </FieldHint>
              </div>
            )}
            {shelves.length > 0 && (
              <div className="mt-3">
                <Label htmlFor="subcategorySlug" required>
                  Shelf
                </Label>
                <select
                  id="subcategorySlug"
                  value={subcategory}
                  onChange={(e) => setSubcategory(e.target.value)}
                  className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
                >
                  <option value="" disabled>
                    Pick where this sits…
                  </option>
                  {shelves.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.label}
                    </option>
                  ))}
                  <option value={PROPOSE_SUBCATEGORY_SLUG}>
                    My shelf isn't listed — suggest one
                  </option>
                </select>
                {/*
                 * The select itself is unnamed: the "suggest one" sentinel must
                 * never reach the server as a shelf slug. The hidden field is
                 * what submits, and it blanks out while proposing.
                 */}
                <input
                  type="hidden"
                  name="subcategorySlug"
                  value={proposingShelf ? "" : subcategory}
                />
                <FieldError message={state.fieldErrors?.subcategorySlug} />
                {proposingShelf ? (
                  <ProposeShelfInline productId={defaults.productId} categorySlug={category} />
                ) : subcategoryRequiresSize(category, subcategory) ? (
                  <FieldHint>
                    Clothing needs sizes — add at least one size variant (S, M, L…) in the variants
                    section before publishing.
                  </FieldHint>
                ) : (
                  <FieldHint>
                    Buyers filter by shelf, and Google Shopping requires it — pick the closest fit.
                  </FieldHint>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <Label htmlFor="basePriceInr" required>
            Your price (INR) — what you receive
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
          {priceInr > 0 && (
            <dl className="border-mist bg-bone-d/40 text-body-sm mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xs border p-3">
              <dt className="text-stone">You receive, per piece</dt>
              <dd className="text-ink font-medium tabular-nums">
                {formatCurrency(priceInr, "INR", { hideDecimals: true })}
              </dd>
              <dt className="text-stone">haat margin · {marginLabel}</dt>
              <dd className="text-stone tabular-nums">
                + {formatCurrency(listRupees - priceInr, "INR", { hideDecimals: true })}
              </dd>
              <dt className="text-ink border-mist border-t pt-1">Buyers see</dt>
              <dd className="text-ink border-mist border-t pt-1 font-medium tabular-nums">
                {formatCurrency(listRupees, "INR", { hideDecimals: true })}
              </dd>
            </dl>
          )}
          {defaults.priceMinUsd && defaults.priceMaxUsd ? (
            <FieldHint>
              AI suggested ${defaults.priceMinUsd}-${defaults.priceMaxUsd} USD as a tasteful
              starting band. Nothing is deducted from your price — haat's margin is added on top and
              covers payments, marketing, buyer protection and ambassador commissions.
            </FieldHint>
          ) : (
            <FieldHint>
              Nothing is deducted from your price. haat's margin is added on top and covers
              payments, marketing, buyer protection and ambassador commissions. Shipping and duties
              are charged to the buyer separately.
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

        {/* Geographical Indication — a CLAIM, not a self-certification. The
            brass GI stamp only appears once an admin verifies the appellation
            against the registry; here the seller records the claim. */}
        <fieldset className="border-mist rounded-xs border p-4">
          <legend className="text-label text-stone px-1 uppercase tracking-[1.5px]">
            Geographical Indication
          </legend>
          {defaults.giVerified ? (
            <div className="flex flex-col gap-1">
              <p className="text-body-sm text-ink flex items-center gap-2">
                <span className="border-sage text-sage rounded-pill border px-2 py-0.5 text-caption uppercase tracking-[1px]">
                  GI verified
                </span>
                <span>{defaults.giRegion}</span>
              </p>
              <p className="text-body-sm text-stone">
                The brass GI stamp is live on this listing. To change the GI, reach out to us.
              </p>
              {/* Preserve the verified claim on save. */}
              <input type="hidden" name="giClaimed" value="on" />
              <input type="hidden" name="giRegion" value={defaults.giRegion ?? ""} />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <label className="text-body text-ink flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  name="giClaimed"
                  checked={giClaimed}
                  onChange={(e) => setGiClaimed(e.target.checked)}
                  className="accent-ink mt-1"
                />
                <span>
                  This product carries a GI tag
                  <span className="text-body-sm text-stone block">
                    A Geographical Indication ties a craft to its place — like Kashmir Pashmina or
                    Banarasi silk.
                  </span>
                </span>
              </label>
              {giClaimed && (
                <div className="ms-7 max-w-[340px]">
                  <Label htmlFor="giRegion" required>
                    GI name
                  </Label>
                  <Input
                    id="giRegion"
                    name="giRegion"
                    defaultValue={defaults.giRegion ?? ""}
                    placeholder="e.g. Kashmir Pashmina"
                    maxLength={80}
                  />
                  <FieldError message={state.fieldErrors?.giRegion} />
                  <FieldHint>
                    We verify GI claims against the official registry before the brass GI stamp
                    shows to buyers. Until then it stays pending — no stamp yet.
                  </FieldHint>
                </div>
              )}
            </div>
          )}
        </fieldset>

        {/* Bulk orders (RFQ) — seller opt-in. Buyers can ask for a quote on
            larger quantities; the seller chooses whether to reply. */}
        <fieldset className="border-mist rounded-xs border p-4">
          <legend className="text-label text-stone px-1 uppercase tracking-[1.5px]">
            Bulk orders
          </legend>
          <label className="text-body text-ink flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              name="rfqEnabled"
              checked={rfqEnabled}
              onChange={(e) => setRfqEnabled(e.target.checked)}
              className="accent-ink mt-1"
            />
            <span>
              Accept bulk quote requests
              <span className="text-body-sm text-stone block">
                Buyers can ask you for a price on larger quantities. It's entirely your choice
                whether to reply — nothing's committed until you send a quote.
              </span>
            </span>
          </label>
          {rfqEnabled && (
            <div className="ms-7 mt-3 max-w-[240px]">
              <Label htmlFor="rfqMinQty" required>
                Minimum quantity for a quote
              </Label>
              <Input
                id="rfqMinQty"
                name="rfqMinQty"
                type="number"
                inputMode="numeric"
                min={1}
                defaultValue={defaults.rfqMinQty ?? ""}
                placeholder="e.g. 50"
                className="font-mono"
              />
              <FieldError message={state.fieldErrors?.rfqMinQty} />
            </div>
          )}
          <label className="text-body text-ink mt-4 flex cursor-pointer items-start gap-2.5 border-t border-mist pt-4">
            <input
              type="checkbox"
              name="bulkOnly"
              checked={bulkOnly}
              onChange={(e) => {
                setBulkOnly(e.target.checked);
                if (e.target.checked) setRfqEnabled(true);
              }}
              className="accent-ink mt-1"
            />
            <span>
              Sell in bulk only — no single orders
              <span className="text-body-sm text-stone block">
                Buyers can't add this to a cart; they can only request a bulk quote. Choose this if
                you take wholesale orders and not retail.
              </span>
            </span>
          </label>
        </fieldset>

        <div>
          <Label htmlFor="hsCode" required>
            HS code
          </Label>
          <Input
            id="hsCode"
            name="hsCode"
            defaultValue={defaults.hsCode}
            maxLength={8}
            className="max-w-48 font-mono"
          />
          <FieldError message={state.fieldErrors?.hsCode} />
        </div>

        {/* Weight — decimals in the unit the seller actually measures in. */}
        <div>
          <Label htmlFor="weightValue" required>
            Weight
          </Label>
          <div className="flex gap-2">
            <Input
              id="weightValue"
              name="weightValue"
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              defaultValue={defaults.weightValue || ""}
              onChange={(e) => setWeightValue(e.target.value)}
              className="min-w-0 flex-1"
            />
            <select
              id="weightUnit"
              name="weightUnit"
              aria-label="Weight unit"
              value={weightUnit}
              onChange={(e) => setWeightUnit(e.target.value as WeightUnit)}
              className="border-mist bg-paper text-body text-ink h-11 shrink-0 rounded-xs border px-3"
            >
              {WEIGHT_UNITS.map((u) => (
                <option key={u} value={u}>
                  {WEIGHT_UNIT_LABELS[u]}
                </option>
              ))}
            </select>
          </div>
          <FieldError message={state.fieldErrors?.weightValue} />
          <FieldHint>
            Decimals are fine — 0.35 g, 1.25 ct, 2.4 kg. Buyers see it as you enter it.
            {shipGrams > 0 && ` Shipping is worked out on ${shipGrams.toLocaleString("en-US")} g.`}
          </FieldHint>
        </div>

        {/* Dimensions — three sides and one unit for all of them. */}
        <fieldset>
          <legend className="text-body-sm text-stone mb-1.5 font-medium">
            Size
            <span aria-hidden className="text-madder ms-1">
              *
            </span>
          </legend>
          <div className="grid grid-cols-[1fr_1fr_1fr_auto] items-start gap-2">
            {(
              [
                ["length", "Length", defaults.length],
                ["width", "Width", defaults.width],
                ["height", "Height", defaults.height],
              ] as const
            ).map(([field, label, value]) => (
              <div key={field} className="min-w-0">
                <Label htmlFor={field} className="text-caption mb-1 block">
                  {label}
                </Label>
                <Input
                  id={field}
                  name={field}
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min={0}
                  defaultValue={value || ""}
                />
                <FieldError message={state.fieldErrors?.[field]} />
              </div>
            ))}
            <div>
              <Label htmlFor="dimensionUnit" className="text-caption mb-1 block">
                Unit
              </Label>
              <select
                id="dimensionUnit"
                name="dimensionUnit"
                defaultValue={defaults.dimensionUnit}
                className="border-mist bg-paper text-body text-ink h-11 rounded-xs border px-3"
              >
                {DIMENSION_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <FieldHint>
            Of the piece itself, decimals allowed. Use mm for small jewellery and stones.
          </FieldHint>
        </fieldset>

        <div className="border-mist border-t pt-5">
          <Label htmlFor="sellerNote">Private note (only you see this)</Label>
          <Textarea
            id="sellerNote"
            name="sellerNote"
            defaultValue={defaults.sellerNote ?? ""}
            rows={3}
            maxLength={1000}
            placeholder="e.g. Shelf B3 · runs small, size up · gift-wrap on request · supplier SKU 4471"
          />
          <FieldError message={state.fieldErrors?.sellerNote} />
          <FieldHint>
            Never shown to buyers. We surface it on the order when someone buys this piece, so you
            have your own details to hand.
          </FieldHint>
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
          <div className="flex items-center gap-3">
            <Button
              type="submit"
              variant="secondary"
              isLoading={pending}
              onClick={() => {
                intentRef.current = "save";
              }}
            >
              Save changes
            </Button>
            {/* Autosave keeps drafts from ever losing typed data. */}
            <span className="text-caption text-stone" aria-live="polite">
              {autosave === "saving" ? "Saving draft…" : autosave === "saved" ? "Draft saved" : ""}
            </span>
          </div>
          <Button
            type="submit"
            size="lg"
            isLoading={pending}
            disabled={restricted}
            onClick={() => {
              intentRef.current = "publish";
            }}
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
