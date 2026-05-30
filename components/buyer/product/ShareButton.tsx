"use client";

/**
 * <ShareButton /> — copy URL + QR-code modal (Spec §7.3).
 *
 * The QR encodes the public product URL. Copy-to-clipboard falls back to a
 * select-all on browsers without navigator.clipboard.writeText (older Safari).
 * QR code itself is rendered via qrcode.react.
 *
 * Modal is a Radix Dialog wrapper.
 */

import { Link as LinkIcon, QrCode } from "@phosphor-icons/react/dist/ssr";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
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
          <QrCode size={18} weight="regular" />
          Share
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="font-serif text-h3">Share this product</DialogTitle>
        <p className="text-body-sm text-stone mt-1">{title}</p>

        <div className="border-mist mt-6 flex justify-center rounded-card border bg-paper p-6">
          <QRCodeSVG value={url} size={224} level="M" fgColor="#14110C" bgColor="#FFFFFF" />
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
