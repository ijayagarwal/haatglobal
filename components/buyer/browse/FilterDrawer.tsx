"use client";

import { CaretDown, SlidersHorizontal } from "@phosphor-icons/react";
import { type ReactNode, useState } from "react";

/**
 * On phones the filter panel folds behind one "Filters" button so the
 * pieces come first; from md up it's always open as the sidebar. The page
 * keys this component on the current query, so applying filters closes it.
 */
export function FilterDrawer({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="browse-filters"
        onClick={() => setOpen((o) => !o)}
        className="border-mist text-body-sm text-ink hover:border-ink flex w-full items-center justify-between rounded-xs border px-4 py-3 md:hidden"
      >
        <span className="inline-flex items-center gap-2 font-medium">
          <SlidersHorizontal size={18} aria-hidden />
          {label}
        </span>
        <CaretDown
          size={14}
          aria-hidden
          className={`transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id="browse-filters" className={open ? "mt-5 block" : "hidden md:block"}>
        {children}
      </div>
    </div>
  );
}
