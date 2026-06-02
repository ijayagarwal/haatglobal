"use client";

import { useActionState } from "react";
import { type RegisterState, registerBusiness } from "@/lib/b2b/register";

const COMMON_COUNTRIES: Array<[code: string, label: string]> = [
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
];

export function RegisterForm() {
  const [state, action, pending] = useActionState<RegisterState | undefined, FormData>(
    registerBusiness,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-5">
      <label className="text-body-sm text-stone block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Business name
        </span>
        <input
          type="text"
          name="businessName"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. Brooklyn Studio Sourcing LLC"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="text-body-sm text-stone block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            HQ country
          </span>
          <select
            name="country"
            required
            defaultValue=""
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          >
            <option value="" disabled>
              Pick a country
            </option>
            {COMMON_COUNTRIES.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </label>

        <label className="text-body-sm text-stone block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Registration number
            <span className="text-stone/60 ms-1 normal-case">(optional)</span>
          </span>
          <input
            type="text"
            name="registrationNumber"
            maxLength={60}
            placeholder="EIN / CIN / VAT / …"
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <label className="text-body-sm text-stone block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Website
          <span className="text-stone/60 ms-1 normal-case">(optional)</span>
        </span>
        <input
          type="url"
          name="website"
          maxLength={200}
          placeholder="https://"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="text-body-sm text-stone block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Business email
        </span>
        <input
          type="email"
          name="businessEmail"
          required
          placeholder="procurement@yourcompany.com"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
        <span className="text-caption text-stone mt-1 block">
          We'll send a verification link here. Sellers don't see RFQs from unverified accounts.
        </span>
      </label>

      <button
        type="submit"
        disabled={pending}
        className="bg-indigo text-paper hover:bg-indigo/90 disabled:opacity-50 mt-2 inline-flex items-center justify-center self-start rounded-card px-6 py-3 text-body-sm font-medium transition-colors"
      >
        {pending ? "Saving…" : "Create business account"}
      </button>

      {state?.message && !state.ok && (
        <p className="text-madder text-body-sm" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
