"use client";

/**
 * AddressForm — left column of /checkout (Spec §B-04).
 *
 * Contact (email + optional phone) + ship-to (recipient, line 1, line 2,
 * city, region, postal, country). Inline per-field errors via the Zod
 * schema (lib/checkout/schema.ts). Country change is the only field that
 * the parent CheckoutView reads back live — it drives the right-column
 * landed-cost recalc.
 *
 * Address autocomplete: at MVP we render a small <datalist> of common
 * destination cities for the selected country so the field feels alive
 * without a Google Places dep. The real Places API swaps in by replacing
 * the datalist with a controlled async suggestion list (P6).
 *
 * Honest behaviour: blanking a required field shows the inline error on
 * blur; the parent's submit can disable until the schema parses clean.
 */

import { Check } from "@phosphor-icons/react";
import { CHECKOUT_COUNTRIES, type CheckoutInput } from "@/lib/checkout/schema";

const CITY_SUGGESTIONS: Record<string, string[]> = {
  US: ["Brooklyn", "Austin", "San Francisco", "Boston", "Seattle"],
  GB: ["London", "Manchester", "Edinburgh", "Bristol"],
  AE: ["Dubai", "Abu Dhabi", "Sharjah"],
  CA: ["Toronto", "Vancouver", "Montréal"],
  AU: ["Sydney", "Melbourne", "Brisbane"],
  SG: ["Singapore"],
  DE: ["Berlin", "Munich", "Hamburg"],
  FR: ["Paris", "Lyon", "Marseille"],
  IN: ["Mumbai", "Delhi", "Bengaluru", "Chennai", "Kolkata"],
};

const COUNTRY_LABELS: Record<string, string> = {
  US: "United States",
  GB: "United Kingdom",
  AE: "United Arab Emirates",
  CA: "Canada",
  AU: "Australia",
  SG: "Singapore",
  DE: "Germany",
  FR: "France",
  IN: "India",
  OTHER: "Other (not listed)",
};

export type AddressFormProps = {
  values: CheckoutInput;
  errors: Partial<Record<string, string>>;
  onChange: (next: CheckoutInput) => void;
  /** True once the buyer has tried to submit; toggles error visibility. */
  showErrors: boolean;
};

export function AddressForm({ values, errors, onChange, showErrors }: AddressFormProps) {
  function setContact<K extends keyof CheckoutInput["contact"]>(
    field: K,
    value: CheckoutInput["contact"][K],
  ) {
    onChange({ ...values, contact: { ...values.contact, [field]: value } });
  }
  function setShipTo<K extends keyof CheckoutInput["shipTo"]>(
    field: K,
    value: CheckoutInput["shipTo"][K],
  ) {
    onChange({ ...values, shipTo: { ...values.shipTo, [field]: value } });
  }

  const cityListId = `city-suggestions-${values.shipTo.country}`;
  const cities = CITY_SUGGESTIONS[values.shipTo.country] ?? [];

  return (
    <div className="flex flex-col gap-10">
      <section>
        <h2 className="font-serif text-h3 mb-1">Contact</h2>
        <p className="text-body-sm text-stone mb-5">
          We'll send order updates here. No marketing unless you ask.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Email"
            id="email"
            type="email"
            autoComplete="email"
            value={values.contact.email}
            error={showErrors ? errors["contact.email"] : undefined}
            onChange={(v) => setContact("email", v)}
            required
          />
          <Field
            label="Phone (optional)"
            id="phone"
            type="tel"
            autoComplete="tel"
            value={values.contact.phone ?? ""}
            error={showErrors ? errors["contact.phone"] : undefined}
            onChange={(v) => setContact("phone", v)}
          />
        </div>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-1">Ship to</h2>
        <p className="text-body-sm text-stone mb-5">
          Where the piece is headed. Country drives shipping + duties — change it and the summary
          updates.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Recipient name"
            id="fullName"
            autoComplete="name"
            className="sm:col-span-2"
            value={values.shipTo.fullName}
            error={showErrors ? errors["shipTo.fullName"] : undefined}
            onChange={(v) => setShipTo("fullName", v)}
            required
          />
          <Field
            label="Street address"
            id="line1"
            autoComplete="address-line1"
            className="sm:col-span-2"
            value={values.shipTo.line1}
            error={showErrors ? errors["shipTo.line1"] : undefined}
            onChange={(v) => setShipTo("line1", v)}
            required
          />
          <Field
            label="Apartment, suite, etc. (optional)"
            id="line2"
            autoComplete="address-line2"
            className="sm:col-span-2"
            value={values.shipTo.line2 ?? ""}
            error={showErrors ? errors["shipTo.line2"] : undefined}
            onChange={(v) => setShipTo("line2", v)}
          />
          <Field
            label="City"
            id="city"
            autoComplete="address-level2"
            list={cityListId}
            value={values.shipTo.city}
            error={showErrors ? errors["shipTo.city"] : undefined}
            onChange={(v) => setShipTo("city", v)}
            required
          />
          <datalist id={cityListId}>
            {cities.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <Field
            label="State / region"
            id="region"
            autoComplete="address-level1"
            value={values.shipTo.region}
            error={showErrors ? errors["shipTo.region"] : undefined}
            onChange={(v) => setShipTo("region", v)}
            required
          />
          <Field
            label="Postal / ZIP code"
            id="postalCode"
            autoComplete="postal-code"
            value={values.shipTo.postalCode}
            error={showErrors ? errors["shipTo.postalCode"] : undefined}
            onChange={(v) => setShipTo("postalCode", v)}
            required
          />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="country" className="text-label text-stone uppercase tracking-[1.5px]">
              Country
            </label>
            <select
              id="country"
              autoComplete="country"
              value={values.shipTo.country}
              onChange={(e) =>
                setShipTo("country", e.target.value as CheckoutInput["shipTo"]["country"])
              }
              className="border-mist bg-paper text-body h-11 rounded-xs border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
            >
              {CHECKOUT_COUNTRIES.map((c) => (
                <option key={c} value={c}>
                  {COUNTRY_LABELS[c] ?? c}
                </option>
              ))}
            </select>
            <p className="text-caption text-sage inline-flex items-center gap-1">
              <Check size={12} weight="bold" aria-hidden />
              Landed cost recalculates as you change this.
            </p>
          </div>

          {values.shipTo.country === "OTHER" && (
            <Field
              label="Country name"
              id="countryName"
              autoComplete="country-name"
              className="sm:col-span-2"
              value={values.shipTo.countryName ?? ""}
              error={showErrors ? errors["shipTo.countryName"] : undefined}
              onChange={(v) => setShipTo("countryName", v)}
              required
            />
          )}
          {values.shipTo.country === "OTHER" && (
            <p className="text-caption text-stone sm:col-span-2">
              We'll ship on a standard international rate. Import duties + taxes for this
              destination are paid on delivery (not included in the price).
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function Field({
  label,
  id,
  value,
  onChange,
  error,
  className,
  required,
  type = "text",
  autoComplete,
  list,
}: {
  label: string;
  id: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  className?: string;
  required?: boolean;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
  list?: string;
}) {
  const errId = `${id}-error`;
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <label htmlFor={id} className="text-label text-stone uppercase tracking-[1.5px]">
        {label}
        {required && <span className="text-madder ms-1">*</span>}
      </label>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        list={list}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errId : undefined}
        className={`border-mist bg-paper text-body h-11 rounded-xs border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder ${
          error ? "border-madder" : ""
        }`}
      />
      {error && (
        <p id={errId} className="text-caption text-madder">
          {error}
        </p>
      )}
    </div>
  );
}
