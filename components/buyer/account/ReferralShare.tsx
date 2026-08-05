"use client";

/**
 * <ReferralShare /> — the invite link, one tap from being sent.
 *
 * Uses the Web Share sheet where the device has one (that's where invites
 * actually get sent — WhatsApp, Messages), and falls back to copy-to-
 * clipboard everywhere else. Both paths confirm, because a share action that
 * looks like it did nothing gets tapped again and again.
 */

import { Check, Copy, ShareNetwork } from "@phosphor-icons/react";
import { useState } from "react";

export function ReferralShare({ code, shareUrl }: { code: string; shareUrl: string }) {
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState<boolean | null>(null);

  // Resolved on first interaction rather than at render: navigator.share
  // doesn't exist during SSR, and checking in an effect would flash the
  // wrong button on hydration.
  function shareSupported() {
    if (canShare !== null) return canShare;
    const supported = typeof navigator !== "undefined" && typeof navigator.share === "function";
    setCanShare(supported);
    return supported;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked by permissions; the input below is
      // selectable so the link is still gettable by hand.
      setCopied(false);
    }
  }

  async function share() {
    if (!shareSupported()) {
      await copy();
      return;
    }
    try {
      await navigator.share({
        title: "haat — made in India, sent worldwide",
        text: "I've been buying from haat — verified Indian makers, honest prices. Here's my invite:",
        url: shareUrl,
      });
    } catch {
      // User dismissed the sheet; nothing to report.
    }
  }

  return (
    <div className="border-mist bg-paper rounded-card border p-5">
      <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Your invite code</p>
      <p className="font-serif text-h2 text-ink mb-4 tracking-[1px]">{code}</p>

      <label htmlFor="referralLink" className="sr-only">
        Your invite link
      </label>
      <input
        id="referralLink"
        readOnly
        value={shareUrl}
        onFocus={(e) => e.currentTarget.select()}
        className="border-mist bg-bone-d/40 text-body-sm text-stone h-11 w-full rounded-xs border px-3 font-mono"
      />

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void share()}
          className="bg-ink text-paper hover:bg-ink/90 inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xs px-5 py-2.5 text-body-sm font-medium transition-[background-color,transform] duration-150 ease-[var(--ease-signature)] active:scale-[0.98]"
        >
          <ShareNetwork size={16} weight="bold" aria-hidden />
          Share invite
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          className="border-ink text-ink hover:bg-ink hover:text-paper inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xs border px-5 py-2.5 text-body-sm font-medium transition-[background-color,color,transform] duration-150 ease-[var(--ease-signature)] active:scale-[0.98]"
        >
          {copied ? (
            <>
              <Check size={16} weight="bold" aria-hidden />
              Copied
            </>
          ) : (
            <>
              <Copy size={16} weight="bold" aria-hidden />
              Copy link
            </>
          )}
        </button>
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? "Invite link copied to clipboard" : ""}
      </p>
    </div>
  );
}
