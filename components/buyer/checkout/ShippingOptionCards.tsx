"use client";

/**
 * Shipping option cards (Spec §B-04).
 *
 * Standard ships today via the mock logistics provider — Express becomes
 * a real option when the Phase 4 router (Xindus / DHL / FedEx) lands and
 * we can quote both rates honestly. Until then the Express card is
 * disabled with an explicit note, not hidden — the buyer should see the
 * roadmap, and the option's shape stays stable for when it activates.
 */

import { Lightning, Package } from "@phosphor-icons/react";
import type { ShippingOption } from "@/lib/checkout/schema";

type Props = {
  value: ShippingOption;
  onChange: (next: ShippingOption) => void;
  /** Formatted price for the Standard option (right column gives the total). */
  standardPriceLabel: string | null;
  /** Inclusive ETA window — same shape the bundle returns. */
  etaWindow: [number, number] | null;
};

export function ShippingOptionCards({ value, onChange, standardPriceLabel, etaWindow }: Props) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="sr-only">Shipping option</legend>

      <Card
        selected={value === "standard"}
        onClick={() => onChange("standard")}
        icon={<Package size={20} weight="light" />}
        title="Standard"
        subtitle={
          etaWindow
            ? `Arrives in ${etaWindow[0]}–${etaWindow[1]} business days`
            : "ETA shown after destination is set"
        }
        price={standardPriceLabel ?? "Included"}
        disabled={false}
      />

      <Card
        selected={false}
        onClick={() => {}}
        icon={<Lightning size={20} weight="light" />}
        title="Express"
        subtitle="Arrives when the multi-carrier router lands"
        price="Soon"
        disabled
      />
    </fieldset>
  );
}

function Card({
  selected,
  onClick,
  icon,
  title,
  subtitle,
  price,
  disabled,
}: {
  selected: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  price: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      disabled={disabled}
      className={
        disabled
          ? "border-mist bg-paper text-stone/60 rounded-card cursor-not-allowed border p-4 text-start"
          : selected
            ? "border-ink bg-paper text-ink rounded-card border-2 p-4 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
            : "border-mist bg-paper text-ink hover:border-ink rounded-card border p-4 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder"
      }
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-2 font-serif text-h4">
          {icon}
          {title}
        </span>
        <span className="text-body-sm tabular-nums">{price}</span>
      </div>
      <p className="text-body-sm text-stone">{subtitle}</p>
    </button>
  );
}
