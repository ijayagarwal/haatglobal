"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { type RequestSampleState, requestSample } from "@/lib/samples/order";

const COUNTRIES: Array<[string, string]> = [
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

/**
 * SampleRequestForm — Plan P5.C046.
 *
 * Single-column shipping address. The buyer-side product price
 * + DHL Express subsidy don't need to be re-entered (they're
 * fixed in policy). After submit, redirect to the new order's
 * confirmation page so the buyer sees a tracking shell.
 */
export function SampleRequestForm({ productId }: { productId: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<RequestSampleState | undefined, FormData>(
    requestSample,
    undefined,
  );

  useEffect(() => {
    if (state?.ok && state.orderNumber) {
      router.push(`/orders/${state.orderNumber}`);
    }
  }, [state, router]);

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="productId" value={productId} />

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Full name (recipient)
        </span>
        <input
          type="text"
          name="fullName"
          required
          minLength={2}
          maxLength={120}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Address line 1
        </span>
        <input
          type="text"
          name="line1"
          required
          minLength={2}
          maxLength={200}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Address line 2 <span className="text-stone/60 normal-case">(optional)</span>
        </span>
        <input
          type="text"
          name="line2"
          maxLength={200}
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <div className="grid gap-4 md:grid-cols-3">
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">City</span>
          <input
            type="text"
            name="city"
            required
            maxLength={80}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            State / region
          </span>
          <input
            type="text"
            name="region"
            required
            maxLength={80}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Postal code
          </span>
          <input
            type="text"
            name="postalCode"
            required
            maxLength={20}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">Country</span>
        <select
          name="country"
          required
          defaultValue=""
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        >
          <option value="" disabled>
            Pick a country
          </option>
          {COUNTRIES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <div className="border-mist mt-2 flex items-center justify-between rounded-card border bg-bone-d/40 px-4 py-3">
        <div>
          <p className="text-label text-stone uppercase tracking-[1.5px]">Total today</p>
          <p className="font-serif text-h3">$1.00</p>
        </div>
        <p className="text-caption text-stone max-w-[200px] text-end">
          DHL Express shipping subsidised by haat
        </p>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 mt-2 inline-flex items-center justify-center self-start rounded-card px-6 py-3 text-body-sm font-medium transition-colors"
      >
        {pending ? "Placing…" : "Send me the sample"}
      </button>

      {state?.message && !state.ok && (
        <p className="text-madder text-body-sm" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
