"use client";

/**
 * Seller signup Step 2 — Business basics. (Spec §7.1 / §10 S-01)
 *
 * Single page form. Sections, top to bottom:
 *   1. Business name + type
 *   2. Location (city / state / pincode)
 *   3. Primary category (12-icon visual grid)
 *   4. Languages spoken (chips)
 *
 * Sections are visual only — the form itself is one <form> with one action.
 * The Server Action returns field-level errors via useActionState; we surface
 * them inline next to each input. On success it redirects to /seller/signup/identity.
 */

import { useActionState, useState } from "react";
import { CategoryGrid, type CategoryOption } from "@/components/seller/CategoryGrid";
import { Button } from "@/components/ui/Button";
import { ChipMultiSelect } from "@/components/ui/ChipMultiSelect";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { INDIAN_STATES, normalizeIndianState } from "@/lib/geo/india-states";
import type { SellerActionState } from "@/lib/seller/actions";
import { BUSINESS_TYPES, OTHER_CATEGORY_SENTINEL, SELLER_LANGUAGES } from "@/lib/seller/schemas";
import { cn } from "@/lib/utils";

const initial: SellerActionState = { ok: false };

export type SellerBusinessDefaults = {
  businessName?: string | null;
  businessType?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  categoryPrimary?: string | null;
  languagesSpoken?: string[] | null;
  shipsInternationally?: boolean | null;
  socialLinks?: string | null;
  otherPlatforms?: string | null;
};

export function SellerBusinessForm({
  categories,
  defaults,
  action,
  hiddenFields,
}: {
  categories: CategoryOption[];
  defaults: SellerBusinessDefaults;
  action: (prev: SellerActionState, formData: FormData) => Promise<SellerActionState>;
  hiddenFields?: Record<string, string>;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  const errors = state.fieldErrors ?? {};

  // Is the saved primary category a curated slug, or a custom "Other" craft?
  const curatedSlugs = new Set(categories.map((c) => c.slug));
  const savedPrimary = defaults.categoryPrimary ?? "";
  const isCustomPrimary = savedPrimary.length > 0 && !curatedSlugs.has(savedPrimary);
  const [isOther, setIsOther] = useState(isCustomPrimary);

  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">Tell us about your business</h1>
      <p className="text-body text-stone mb-8">
        A few details we'll use across your shop, listings, and shipping documents. You can edit
        these later in settings.
      </p>

      <form
        action={formAction}
        onChange={(e) => {
          const target = e.target;
          if (
            target instanceof HTMLInputElement &&
            target.name === "categoryPrimary" &&
            target.type === "radio"
          ) {
            setIsOther(target.value === OTHER_CATEGORY_SENTINEL);
          }
        }}
        className="flex flex-col gap-10"
        noValidate
      >
        {hiddenFields &&
          Object.entries(hiddenFields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
        {/* 1. Business identity */}
        <section className="flex flex-col gap-4">
          <h2 className="text-label text-stone uppercase tracking-[2px]">Business</h2>
          <div>
            <Label htmlFor="businessName" required>
              Business name
            </Label>
            <Input
              id="businessName"
              name="businessName"
              autoComplete="organization"
              defaultValue={defaults.businessName ?? ""}
              placeholder="Ganges Handicrafts"
            />
            <FieldError message={errors.businessName} />
          </div>

          <fieldset>
            <legend className="text-body-sm text-ink mb-2">
              Business type <span className="text-madder">*</span>
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {BUSINESS_TYPES.map((opt) => {
                const isChecked = defaults.businessType === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={cn(
                      "rounded-card border px-4 py-3 transition-colors cursor-pointer",
                      "has-[:checked]:border-ink has-[:checked]:bg-bone-d",
                      isChecked ? "border-ink bg-bone-d" : "border-mist",
                    )}
                  >
                    <input
                      type="radio"
                      name="businessType"
                      value={opt.value}
                      defaultChecked={isChecked}
                      className="sr-only"
                    />
                    <span className="text-body-sm text-ink">{opt.label}</span>
                  </label>
                );
              })}
            </div>
            <FieldError message={errors.businessType} />
          </fieldset>
        </section>

        {/* 2. Location */}
        <section className="flex flex-col gap-4">
          <h2 className="text-label text-stone uppercase tracking-[2px]">Where you're based</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_160px]">
            <div>
              <Label htmlFor="city" required>
                City
              </Label>
              <Input
                id="city"
                name="city"
                autoComplete="address-level2"
                defaultValue={defaults.city ?? ""}
                placeholder="Jaipur"
              />
              <FieldError message={errors.city} />
            </div>
            <div>
              <Label htmlFor="state" required>
                State
              </Label>
              {/* A picker, not free text: buyers filter by where pieces are
                  made, so "RJ" and "Rajasthan" must be the same place. An
                  unrecognised value already on file stays selectable. */}
              <select
                id="state"
                name="state"
                autoComplete="address-level1"
                defaultValue={normalizeIndianState(defaults.state)?.name ?? defaults.state ?? ""}
                className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
              >
                <option value="" disabled>
                  Choose your state
                </option>
                {defaults.state && !normalizeIndianState(defaults.state) && (
                  <option value={defaults.state}>{defaults.state}</option>
                )}
                {INDIAN_STATES.map((s) => (
                  <option key={s.slug} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
              <FieldError message={errors.state} />
            </div>
            <div>
              <Label htmlFor="pincode" required>
                Pincode
              </Label>
              <Input
                id="pincode"
                name="pincode"
                inputMode="numeric"
                autoComplete="postal-code"
                maxLength={6}
                defaultValue={defaults.pincode ?? ""}
                placeholder="302001"
              />
              <FieldError message={errors.pincode} />
            </div>
          </div>
        </section>

        {/* 3. Primary category */}
        <section className="flex flex-col gap-3">
          <h2 className="text-label text-stone uppercase tracking-[2px]">
            What do you primarily make?
          </h2>
          <p className="text-body-sm text-stone">
            Pick one — sellers can list across other categories too, this is just your headline
            craft.
          </p>
          <CategoryGrid
            options={categories}
            defaultValue={
              isCustomPrimary ? OTHER_CATEGORY_SENTINEL : (defaults.categoryPrimary ?? null)
            }
            required
            includeOther
            ariaErrormessage={errors.categoryPrimary ? "categoryPrimary-error" : undefined}
          />
          <FieldError id="categoryPrimary-error" message={errors.categoryPrimary} />
          {isOther && (
            <div className="max-w-md">
              <Label htmlFor="categoryPrimaryOther" required>
                Name your craft
              </Label>
              <Input
                id="categoryPrimaryOther"
                name="categoryPrimaryOther"
                defaultValue={isCustomPrimary ? savedPrimary : ""}
                placeholder="e.g. Tech gadgets, Hardware, Leather goods"
                maxLength={60}
              />
              <FieldError message={errors.categoryPrimaryOther} />
            </div>
          )}
        </section>

        {/* 4. Languages */}
        <section className="flex flex-col gap-3">
          <h2 className="text-label text-stone uppercase tracking-[2px]">Languages you speak</h2>
          <p className="text-body-sm text-stone">
            We'll surface these to buyers who write to you, and to our support team if they need to
            reach out.
          </p>
          <ChipMultiSelect
            name="languagesSpoken"
            options={[...SELLER_LANGUAGES]}
            defaultValue={defaults.languagesSpoken ?? []}
            ariaErrormessage={errors.languagesSpoken ? "languagesSpoken-error" : undefined}
          />
          <FieldError id="languagesSpoken-error" message={errors.languagesSpoken} />
        </section>

        {/* 5. Reach / online presence — optional, helps us understand the seller */}
        <section className="flex flex-col gap-4">
          <h2 className="text-label text-stone uppercase tracking-[2px]">Your reach</h2>
          <p className="text-body-sm text-stone">
            Optional — it helps us understand where you are today. Skip anything that doesn't apply.
          </p>

          <fieldset>
            <legend className="text-body-sm text-ink mb-2">
              Do you already ship internationally?
            </legend>
            <div className="flex gap-2">
              {[
                { v: "yes", l: "Yes" },
                { v: "no", l: "Not yet" },
              ].map((o) => (
                <label
                  key={o.v}
                  className={cn(
                    "rounded-card border px-4 py-2 text-body-sm text-ink cursor-pointer transition-colors",
                    "has-[:checked]:border-ink has-[:checked]:bg-bone-d",
                    defaults.shipsInternationally === (o.v === "yes")
                      ? "border-ink bg-bone-d"
                      : "border-mist",
                  )}
                >
                  <input
                    type="radio"
                    name="shipsInternationally"
                    value={o.v}
                    defaultChecked={defaults.shipsInternationally === (o.v === "yes")}
                    className="sr-only"
                  />
                  {o.l}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <Label htmlFor="socialLinks">Active on social media? Share your links</Label>
            <Textarea
              id="socialLinks"
              name="socialLinks"
              rows={2}
              maxLength={500}
              defaultValue={defaults.socialLinks ?? ""}
              placeholder="Instagram, Facebook, YouTube — handles or links"
            />
          </div>

          <div>
            <Label htmlFor="otherPlatforms">Selling elsewhere online?</Label>
            <Textarea
              id="otherPlatforms"
              name="otherPlatforms"
              rows={2}
              maxLength={500}
              defaultValue={defaults.otherPlatforms ?? ""}
              placeholder="Your website, Amazon, Etsy, other marketplaces — any online presence"
            />
          </div>
        </section>

        {state.message && !state.ok && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}

        <div className="flex items-center gap-3 pt-2">
          <Button type="submit" isLoading={pending}>
            Continue to identity
          </Button>
        </div>
      </form>
    </div>
  );
}
