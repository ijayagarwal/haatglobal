"use client";

/**
 * <MobileDestinationButton /> — single-tap entry into a bottom sheet that
 * combines the buyer's country + currency under one trigger on phones.
 *
 * Why it exists: the desktop nav can carry both a Country and a Currency
 * picker side-by-side. On a 360px phone screen the two native <select>s
 * crowd the right-hand rail with the search + account + cart icons and
 * leave the wordmark with no breathing room. Consolidating them into one
 * icon + label ("US · USD") restores the editorial nav rhythm without
 * losing the picker's reach.
 *
 * The sheet uses Radix Dialog side="bottom" so it slides up from the
 * viewport's base — the native iOS / Android idiom buyers expect. Focus
 * trap + ESC-to-close + outside-click-dismiss come from Radix.
 *
 * Implementation: two native <select>s inside the sheet. Native UI gives
 * us free keyboard, screen-reader, and OS-native picker rendering on
 * iOS / Android with zero ARIA work. Each onChange dispatches the same
 * setCountry / setCurrency server actions the desktop pickers use, then
 * router.refresh() so prices and landed-cost re-render.
 *
 * Visible only below md — desktop keeps the two inline pickers.
 */

import { CaretDown, GlobeHemisphereWest } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/Sheet";
import { SUPPORTED_CURRENCIES } from "@/lib/i18n/config";
import { setCountry, setCurrency } from "@/lib/preferences/actions";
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

export function MobileDestinationButton({
  country,
  currency,
}: {
  country: string;
  currency: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function onCountryChange(next: string) {
    startTransition(async () => {
      await setCountry(next);
      router.refresh();
    });
  }
  function onCurrencyChange(next: string) {
    startTransition(async () => {
      await setCurrency(next);
      router.refresh();
    });
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Change destination and currency"
        className={cn(
          "text-ink hover:bg-bone-d rounded-input inline-flex h-11 min-w-11 items-center justify-center gap-1.5 px-2 md:hidden",
          pending && "opacity-60",
        )}
      >
        <GlobeHemisphereWest size={18} weight="regular" aria-hidden />
        <span className="text-[13px] font-medium tabular-nums">
          {country === "OTHER" ? "Other" : country} · {currency}
        </span>
      </button>

      <SheetContent side="bottom" className="pb-safe">
        <SheetHeader>
          <SheetTitle>Destination</SheetTitle>
        </SheetHeader>
        <SheetBody className="flex flex-col gap-6">
          <DestinationField
            label="Ships to"
            value={country}
            disabled={pending}
            onChange={onCountryChange}
            options={DESTINATIONS}
          />
          <DestinationField
            label="Show prices in"
            value={currency}
            disabled={pending}
            onChange={onCurrencyChange}
            options={SUPPORTED_CURRENCIES.map((c) => ({ code: c, label: c }))}
          />
          <p className="text-caption text-stone leading-relaxed">
            Prices recalculate with shipping + duties for the country you pick.
          </p>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function DestinationField({
  label,
  value,
  disabled,
  onChange,
  options,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (next: string) => void;
  options: ReadonlyArray<{ code: string; label: string }>;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-label text-stone uppercase tracking-[1.5px]">{label}</span>
      <span className="relative">
        <select
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="border-mist bg-paper text-body text-ink h-12 w-full appearance-none rounded-input border ps-3 pe-10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
        >
          {options.map((o) => (
            <option key={o.code} value={o.code}>
              {o.label} {o.code !== o.label ? `· ${o.code}` : ""}
            </option>
          ))}
        </select>
        <CaretDown
          size={14}
          weight="bold"
          className="text-stone pointer-events-none absolute end-3 top-1/2 -translate-y-1/2"
          aria-hidden
        />
      </span>
    </label>
  );
}
