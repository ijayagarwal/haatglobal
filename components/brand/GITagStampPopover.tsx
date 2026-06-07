"use client";

import { useState } from "react";
import { giRegistryUrl } from "@/lib/listing/gi-registry";
import { GITagStamp } from "./GITagStamp";

/**
 * <GITagStampPopover /> — Plan P5.C094.
 *
 * Wraps the GI stamp in a click target that toggles a small
 * popover showing the official GI Registry link. Buyers who
 * tap the stamp to double-check the claim land directly on the
 * IP India registry search for the region.
 *
 * The popover collapses on outside-click; "Open registry" opens
 * in a new tab. Server-friendly fallback: when JS is disabled,
 * the GITagStamp renders normally (popover never opens) and
 * trust is unaffected.
 */
export function GITagStampPopover({
  region,
  size = "md",
}: {
  region?: string;
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const href = giRegistryUrl(region);

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="hover:opacity-90 cursor-pointer transition-opacity"
      >
        <GITagStamp region={region} size={size} />
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30 cursor-default"
          />
          <div
            role="dialog"
            aria-label="GI registration"
            className="border-mist bg-paper text-ink absolute start-0 top-full z-40 mt-2 w-[280px] rounded-card border p-4 shadow-xl"
          >
            <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">GI registration</p>
            <p className="font-serif text-h4">{region ?? "GI Certified"}</p>
            <p className="text-body-sm text-stone mt-2 leading-relaxed">
              Verify this certification on the Government of India's GI Registry — the official
              record of every protected craft.
            </p>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-body-sm text-ink mt-3 inline-flex items-center gap-1 underline-offset-4 hover:underline"
            >
              Open on the GI Registry →
            </a>
          </div>
        </>
      )}
    </span>
  );
}
