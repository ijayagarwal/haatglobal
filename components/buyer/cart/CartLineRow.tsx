"use client";

/**
 * Single line on /cart — photo, title, variant, qty stepper, remove,
 * line subtotal in the buyer's currency.
 *
 * Qty stepper changes call setQuantity on the Zustand store. The parent
 * view re-runs loadCartView on every store change, so the line subtotal
 * + bundle landed cost stay in sync without local arithmetic here.
 *
 * Remove uses the store's remove() — server-side cart_items mirror is
 * out of scope for the buyer-facing /cart at MVP (the login-merge job
 * in P5 syncs the persisted state).
 */

import { Minus, Plus, X } from "@phosphor-icons/react";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/lib/cart/store";
import type { CartLineView } from "@/lib/cart/view-types";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";

export function CartLineRow({ line, currency }: { line: CartLineView; currency: Currency }) {
  const setQuantity = useCart((s) => s.setQuantity);
  const remove = useCart((s) => s.remove);

  function onDec() {
    setQuantity(line.productId, line.qty - 1, line.variantId);
  }
  function onInc() {
    setQuantity(line.productId, line.qty + 1, line.variantId);
  }
  function onRemove() {
    remove(line.productId, line.variantId);
  }

  return (
    <li className="border-mist flex gap-4 border-b py-5 last:border-b-0 last:pb-0">
      <Link
        href={`/products/${line.slug}`}
        className="border-mist bg-bone-d relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-xs border"
      >
        {line.primaryPhotoUrl ? (
          <Image src={line.primaryPhotoUrl} alt="" fill sizes="96px" className="object-cover" />
        ) : null}
      </Link>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="font-serif text-body text-ink leading-snug break-words">
          <Link
            href={`/products/${line.slug}`}
            className="hover:text-madder underline-offset-4 hover:underline"
          >
            {line.titleEn}
          </Link>
        </h3>
        {line.variantLabel && <p className="text-caption text-stone">{line.variantLabel}</p>}
        {line.resellerName && (
          <p className="text-caption text-sage">Picked for you by {line.resellerName}</p>
        )}

        <div className="mt-2 flex items-center gap-3">
          <div className="border-mist inline-flex items-center rounded-xs border">
            <button
              type="button"
              onClick={onDec}
              aria-label={`Decrease quantity of ${line.titleEn}`}
              className="text-stone hover:text-ink h-8 w-8 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
            >
              <Minus size={12} weight="bold" className="mx-auto" aria-hidden />
            </button>
            <span className="text-ink tabular-nums w-8 text-center text-body-sm">{line.qty}</span>
            <button
              type="button"
              onClick={onInc}
              aria-label={`Increase quantity of ${line.titleEn}`}
              className="text-stone hover:text-ink h-8 w-8 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
            >
              <Plus size={12} weight="bold" className="mx-auto" aria-hidden />
            </button>
          </div>

          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${line.titleEn}`}
            className="text-stone hover:text-ink inline-flex items-center gap-1 text-caption underline-offset-4 hover:underline"
          >
            <X size={12} weight="bold" aria-hidden />
            Remove
          </button>
        </div>
      </div>

      {/*
       * Line subtotal — pinned right, never shrinks, never wraps. The
       * title column to the left has min-w-0 + break-words, so it
       * absorbs all the breathing room. Without shrink-0 the price was
       * getting clipped to "$25.2..." on narrow viewports.
       */}
      <div className="text-ink font-serif text-h4 tabular-nums shrink-0 whitespace-nowrap text-end">
        {formatCurrency(line.subtotalMinor, currency, { fromMinor: true })}
      </div>
    </li>
  );
}
