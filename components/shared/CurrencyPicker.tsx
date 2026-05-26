"use client";

/**
 * CurrencyPicker — sets the buyer's display currency. Native <select> for
 * zero-dependency accessibility (keyboard, screen reader, mobile native UI).
 * On change it calls the setCurrency Server Action, which sets the cookie and
 * revalidates so prices reformat server-side.
 *
 * `current` is resolved server-side and passed in, so the first paint is
 * correct (no flash).
 */

import { CaretDown } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { setCurrency } from "@/lib/preferences/actions";
import { cn } from "@/lib/utils";

export function CurrencyPicker({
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
      <span className="sr-only">Currency</span>
      <select
        aria-label="Change currency"
        value={current}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          startTransition(async () => {
            await setCurrency(next);
            router.refresh();
          });
        }}
        className="hover:text-ink cursor-pointer appearance-none bg-transparent py-1 pe-4 ps-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
      >
        {SUPPORTED_CURRENCIES.map((c) => (
          <option key={c} value={c} className="text-ink">
            {c}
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
