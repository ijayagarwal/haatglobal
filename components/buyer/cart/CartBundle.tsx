"use client";

/**
 * A single per-seller bundle on /cart. Header (seller name + ETA window),
 * line list, bundle subtotal/shipping/duty/tax/total, and an honest miss
 * panel when the engine can't quote landed cost for this seller's lines.
 *
 * "Each seller ships separately" is the contract: we render one shipping
 * row per bundle, with the seller's own ETA. Multi-seller carts therefore
 * show each shipping cost honestly side by side rather than averaging.
 */

import { Package } from "@phosphor-icons/react";
import { CartLineRow } from "@/components/buyer/cart/CartLineRow";
import type { CartBundleView } from "@/lib/cart/view-types";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";

export function CartBundle({ bundle, currency }: { bundle: CartBundleView; currency: Currency }) {
  const fmt = (n: number) => formatCurrency(n, currency, { fromMinor: true });
  return (
    <section className="border-mist bg-paper rounded-card border p-5">
      {/*
       * Header: seller name + ETA chip. On mobile we stack so a long
       * seller name doesn't crush "Ships in X-Y business days" off
       * screen; on sm+ we resume the inline baseline alignment.
       */}
      <header className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
        <h2 className="font-serif text-h4 text-ink min-w-0 break-words">{bundle.sellerName}</h2>
        {bundle.cost && (
          <p className="text-caption text-stone shrink-0">
            Ships in {bundle.cost.etaBusinessDays[0]}–{bundle.cost.etaBusinessDays[1]} business days
          </p>
        )}
      </header>

      <ul className="flex flex-col">
        {bundle.lines.map((line) => (
          <CartLineRow key={line.key} line={line} currency={currency} />
        ))}
      </ul>

      {bundle.cost ? (
        <div className="border-mist mt-5 flex flex-col gap-1.5 border-t pt-4 text-body-sm">
          <Row label="Items" value={fmt(bundle.cost.subtotalMinor)} />
          <Row
            label={
              <span className="inline-flex items-center gap-1.5">
                <Package size={14} weight="light" aria-hidden /> Shipping
              </span>
            }
            value={fmt(bundle.cost.shippingMinor)}
          />
          {bundle.cost.dutyMinor > 0 && (
            <Row label="Import duty" value={fmt(bundle.cost.dutyMinor)} />
          )}
          {bundle.cost.taxMinor > 0 && (
            <Row label="Destination tax" value={fmt(bundle.cost.taxMinor)} />
          )}
          <Row
            label={<span className="font-serif text-ink">Bundle total</span>}
            value={<span className="font-serif text-ink">{fmt(bundle.cost.totalMinor)}</span>}
            emphasis
          />
        </div>
      ) : (
        <div className="border-amber bg-amber-l mt-5 rounded-xs border p-3 text-body-sm">
          <p className="text-amber font-medium">Landed cost unavailable.</p>
          {bundle.miss && <p className="text-ink/80 mt-1">{bundle.miss.message}</p>}
        </div>
      )}
    </section>
  );
}

function Row({
  label,
  value,
  emphasis,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  emphasis?: boolean;
}) {
  return (
    <div
      className={
        emphasis
          ? "border-mist mt-1 flex items-baseline justify-between gap-3 border-t pt-2"
          : "flex items-baseline justify-between gap-3"
      }
    >
      {/* Label can wrap / shrink if needed; price never gets clipped. */}
      <span className="text-stone min-w-0">{label}</span>
      <span className="text-ink tabular-nums shrink-0 whitespace-nowrap">{value}</span>
    </div>
  );
}
