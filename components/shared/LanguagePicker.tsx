"use client";

/**
 * LanguagePicker — English only at MVP; future locales render disabled with a
 * phase hint (Build Spec §17.3). The picker exists now so the slot is real and
 * the roadmap is visible; enabling a locale is a one-line flip in
 * lib/i18n/config once its bundle ships.
 */

import { CaretDown } from "@phosphor-icons/react";
import { LOCALES } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

export function LanguagePicker({ tone = "ink" }: { tone?: "ink" | "inverse" }) {
  return (
    <label
      className={cn(
        "relative inline-flex items-center gap-1 rounded-input text-[13px] font-medium",
        tone === "inverse" ? "text-paper/80" : "text-stone",
      )}
    >
      <span className="sr-only">Language</span>
      <select
        aria-label="Change language"
        defaultValue="en"
        className="hover:text-ink cursor-pointer appearance-none bg-transparent py-1 pe-4 ps-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
        onChange={(e) => {
          // Only 'en' is enabled; selecting a future locale is a no-op for now.
          e.preventDefault();
        }}
      >
        {(Object.keys(LOCALES) as (keyof typeof LOCALES)[]).map((code) => {
          const l = LOCALES[code];
          return (
            <option key={code} value={code} disabled={!l.enabled} className="text-ink">
              {l.label}
              {l.enabled ? "" : ` · Phase ${l.phase}`}
            </option>
          );
        })}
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
