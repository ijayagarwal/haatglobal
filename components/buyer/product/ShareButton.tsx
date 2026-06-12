"use client";

/**
 * <ShareButton /> — share sheet for a product listing (Spec §7.3).
 *
 * Three layers, most-capable first:
 *   1. Native share (navigator.share) — on mobile this opens the OS share
 *      sheet, which includes Instagram, WhatsApp, SMS, and every app the
 *      buyer has installed. Rendered as the primary action when supported.
 *   2. Per-network share links — WhatsApp, Telegram, X, Facebook, Email.
 *      Plain intent URLs, no SDKs, open in a new tab/app.
 *   3. Copy link + QR code — the universal fallbacks.
 *
 * Instagram note: Instagram has no web share-intent URL — sharing into IG
 * is only possible through the OS share sheet (layer 1) on mobile.
 */

import {
  EnvelopeSimple,
  Export,
  FacebookLogo,
  Link as LinkIcon,
  TelegramLogo,
  WhatsappLogo,
  XLogo,
} from "@phosphor-icons/react/dist/ssr";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/Dialog";

export function ShareButton({ url, title }: { url: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  // navigator.share only exists in secure contexts on supporting browsers;
  // detect after mount so SSR and the first client render agree.
  useEffect(() => {
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const shareText = `${title} — on haat`;
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(shareText);

  const networks: Array<{ label: string; href: string; Icon: typeof WhatsappLogo }> = [
    {
      label: "WhatsApp",
      href: `https://wa.me/?text=${encodedText}%0A${encodedUrl}`,
      Icon: WhatsappLogo,
    },
    {
      label: "Telegram",
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
      Icon: TelegramLogo,
    },
    {
      label: "X",
      href: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
      Icon: XLogo,
    },
    {
      label: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      Icon: FacebookLogo,
    },
    {
      label: "Email",
      href: `mailto:?subject=${encodedText}&body=${encodedText}%0A%0A${encodedUrl}`,
      Icon: EnvelopeSimple,
    },
  ];

  async function nativeShare() {
    try {
      await navigator.share({ title: shareText, url });
    } catch {
      // Buyer dismissed the sheet — not an error.
    }
  }

  async function copy() {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      // Browser denied access; user can long-press the URL field instead.
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="md">
          <Export size={18} weight="regular" />
          Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="font-serif text-h3">Share this product</DialogTitle>
        <p className="text-body-sm text-stone mt-1">{title}</p>

        {canNativeShare && (
          <Button type="button" fullWidth className="mt-5" onClick={nativeShare}>
            <Export size={18} weight="regular" />
            Share via your apps
          </Button>
        )}

        {/* Network grid — WhatsApp leads (dominant in the seller + diaspora
            audience), then Telegram, X, Facebook, Email. */}
        <div className="mt-5 grid grid-cols-5 gap-2">
          {networks.map(({ label, href, Icon }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Share on ${label}`}
              className="border-mist hover:bg-bone-d text-ink flex flex-col items-center gap-1.5 rounded-card border px-1 py-3 transition-colors"
            >
              <Icon size={22} weight="regular" aria-hidden />
              <span className="text-[10px] leading-none">{label}</span>
            </a>
          ))}
        </div>

        <div className="border-mist mt-5 flex items-stretch overflow-hidden rounded-card border">
          <span className="text-body-sm text-ink truncate flex-1 self-center px-3 font-mono">
            {url}
          </span>
          <button
            type="button"
            onClick={copy}
            className="bg-ink text-paper hover:bg-ink-soft inline-flex items-center gap-2 px-4 text-body-sm transition-colors"
          >
            <LinkIcon size={16} weight="regular" />
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <details className="group mt-5">
          <summary className="text-body-sm text-stone hover:text-ink cursor-pointer list-none underline-offset-4 hover:underline">
            Show QR code
          </summary>
          <div className="border-mist mt-3 flex justify-center rounded-card border bg-paper p-6">
            <QRCodeSVG value={url} size={200} level="M" fgColor="#14110C" bgColor="#FFFFFF" />
          </div>
        </details>

        <div className="mt-6 flex justify-end">
          <DialogClose asChild>
            <Button variant="secondary" size="sm">
              Close
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}
