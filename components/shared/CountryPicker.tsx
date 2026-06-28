"use client";

/**
 * CountryPicker — sets the buyer's destination country. Drives the landed
 * cost the product page renders. Native <select> for zero-dependency
 * accessibility; on change runs `setCountry` then router.refresh() so prices
 * recompute server-side.
 *
 * `current` is resolved server-side and passed in so the first paint is
 * correct (no flash). When the buyer's detected country isn't one we ship
 * to, `current` falls back to "US" — they can pick another, but the picker
 * never lies about where we currently think they are.
 *
 * Why this lives next to the CurrencyPicker rather than at /checkout:
 * the landed-cost number on the product page is meaningful only if the
 * buyer can verify it for their destination. Hiding the picker until
 * checkout makes the promise abstract.
 */

import { CaretDown } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setCountry } from "@/lib/preferences/actions";
import { cn } from "@/lib/utils";

const DESTINATIONS: Array<{ code: string; label: string }> = [
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "AE", label: "UAE" },
  { code: "CA", label: "Canada" },
  { code: "AU", label: "Australia" },
  { code: "SG", label: "Singapore" },
  { code: "DE", label: "Germany" },
  { code: "FR", label: "France" },
  { code: "IN", label: "India" },
  { code: "OTHER", label: "Other" },
];

export function CountryPicker({
  current,
  tone = "ink",
}: {
  current: string;
  tone?: "ink" | "inverse";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label
      className={cn(
        "relative inline-flex items-center gap-1 rounded-input text-[13px] font-medium",
        tone === "inverse" ? "text-paper/80" : "text-stone",
        pending && "opacity-60",
      )}
    >
      <span className="sr-only">Destination</span>
      <select
        aria-label="Change destination country"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(async () => {
            await setCountry(next);
            router.refresh();
          });
        }}
        className="hover:text-ink cursor-pointer appearance-none bg-transparent py-1 pe-4 ps-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
      >
        {DESTINATIONS.map((d) => (
          <option key={d.code} value={d.code} className="text-ink">
            {d.code === "OTHER" ? "Other" : d.code}
          </option>
        ))}
      </select>
      <CaretDown
        size={12}
        weight="bold"
        className="pointer-events-none absolute end-0"
        aria-hidden
      />
    </label>
  );
}
