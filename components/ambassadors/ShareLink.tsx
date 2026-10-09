"use client";

/**
 * <ShareLink /> — one link, three ways out: the device share sheet (where
 * links actually get sent), WhatsApp directly, and copy. Every path confirms,
 * because a share button that looks like it did nothing gets tapped again.
 */

import { Check, Copy, ShareNetwork, WhatsappLogo } from "@phosphor-icons/react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export function ShareLink({
  url,
  text,
  compact = false,
  label,
}: {
  url: string;
  /** Message pre-filled into the share sheet / WhatsApp. */
  text: string;
  compact?: boolean;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function share() {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: "haat", text, url });
      } catch {
        // dismissed
      }
      return;
    }
    await copy();
  }

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
  const btn =
    "inline-flex min-h-9 touch-manipulation items-center gap-1.5 rounded-xs px-3 text-caption font-medium transition-colors";

  return (
    <div className={cn("flex flex-col gap-2", compact && "gap-1.5")}>
      {!compact && (
        <>
          {label && <p className="text-label text-stone uppercase tracking-[1.5px]">{label}</p>}
          <input
            readOnly
            value={url}
            aria-label={label ?? "Your link"}
            onFocus={(e) => e.currentTarget.select()}
            className="border-mist bg-bone-d/40 text-body-sm text-stone h-10 w-full rounded-xs border px-3 font-mono"
          />
        </>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => void copy()}
          className={cn(btn, "border-ink text-ink hover:bg-bone-d border")}
        >
          {copied ? <Check size={14} weight="bold" aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied ? "Copied" : "Copy link"}
        </button>
        <a
          href={whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(btn, "border-mist text-ink hover:border-ink border")}
        >
          <WhatsappLogo size={14} aria-hidden />
          WhatsApp
        </a>
        <button
          type="button"
          onClick={() => void share()}
          className={cn(btn, "bg-ink text-paper hover:bg-ink-soft")}
        >
          <ShareNetwork size={14} weight="bold" aria-hidden />
          Share
        </button>
      </div>
    </div>
  );
}
