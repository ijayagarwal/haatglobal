"use client";

/**
 * <RfqRequestButton /> — buyer-facing "Request a bulk quote" on a listing
 * the seller opted into. Opens an inline form (quantity + optional note);
 * no contact details are collected — haat routes the seller's reply to the
 * buyer's account + email.
 *
 * Signed-out buyers get a sign-in prompt instead of the form, since the
 * reply needs an account to land in.
 */

import { Link as LinkIcon, Package } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { toast } from "@/components/ui/Toaster";
import { createQuoteRequest } from "@/lib/quote-requests/actions";

export function RfqRequestButton({
  productId,
  productTitle,
  minQty,
  isAuthenticated,
}: {
  productId: string;
  productTitle: string;
  minQty: number | null;
  isAuthenticated: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState<string>(minQty ? String(minQty) : "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const pathname = usePathname();

  const floor = minQty ?? 1;

  function onSubmit() {
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty < floor) {
      setError(`Enter a quantity of ${floor.toLocaleString("en-US")} or more.`);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await createQuoteRequest({
        productId,
        quantity: qty,
        note: note || undefined,
      });
      if (!result.ok) {
        if (result.reason === "below_min") {
          setError(`This seller takes bulk quotes from ${floor.toLocaleString("en-US")} units.`);
          return;
        }
        toast.error(
          result.reason === "unavailable"
            ? "Bulk quotes aren't available on this item right now."
            : "Couldn't send your request. Try again in a moment.",
        );
        return;
      }
      setOpen(false);
      setNote("");
      toast.success("Request sent — the seller will reply to your account.");
    });
  }

  if (!isAuthenticated) {
    return (
      <div className="border-mist rounded-card border border-dashed p-4">
        <p className="text-body-sm text-ink flex items-center gap-2 font-medium">
          <Package size={18} weight="light" aria-hidden />
          Need a larger quantity?
        </p>
        <p className="text-body-sm text-stone mt-1">
          <Link
            href={`/login?next=${encodeURIComponent(pathname)}`}
            className="text-ink inline-flex items-center gap-1 underline underline-offset-4"
          >
            <LinkIcon size={14} aria-hidden /> Sign in
          </Link>{" "}
          to request a bulk quote from this seller.
        </p>
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="secondary" size="lg" className="w-full" onClick={() => setOpen(true)}>
        <Package size={18} weight="light" />
        Request a bulk quote
      </Button>
    );
  }

  return (
    <div className="border-mist rounded-card flex flex-col gap-4 border p-4">
      <div>
        <p className="text-body text-ink font-medium">Request a bulk quote</p>
        <p className="text-body-sm text-stone mt-0.5">
          {minQty
            ? `This seller takes bulk requests from ${minQty.toLocaleString("en-US")} units.`
            : "Tell the seller how many you need."}{" "}
          We'll route their reply to your account — no contact details shared.
        </p>
      </div>

      <div className="max-w-[200px]">
        <Label htmlFor="rfq-qty" required>
          Quantity
        </Label>
        <Input
          id="rfq-qty"
          type="number"
          inputMode="numeric"
          min={floor}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          placeholder={String(floor)}
          className="font-mono"
        />
        <FieldError message={error ?? undefined} />
      </div>

      <div>
        <Label htmlFor="rfq-note">Anything the seller should know? (optional)</Label>
        <Textarea
          id="rfq-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={1000}
          placeholder="Customisations, target delivery window, packaging…"
        />
        <p className="text-caption text-stone mt-1">
          Please don't share phone numbers or emails here — haat handles the reply.
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Button size="lg" onClick={onSubmit} isLoading={isPending}>
          Send request
        </Button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
