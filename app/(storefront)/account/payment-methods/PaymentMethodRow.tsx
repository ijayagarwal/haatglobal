"use client";

import { useActionState } from "react";
import { removePaymentMethod, setDefaultPaymentMethod } from "@/lib/buyer/payment-methods";

export function PaymentMethodRow({
  method,
}: {
  method: {
    id: string;
    brand: string | null;
    last4: string | null;
    expMonth: number | null;
    expYear: number | null;
    isDefault: boolean;
    provider: string;
  };
}) {
  const [, defaultAction, defaultPending] = useActionState(setDefaultPaymentMethod, undefined);
  const [, removeAction, removePending] = useActionState(removePaymentMethod, undefined);

  const brandLabel = method.brand
    ? method.brand.charAt(0).toUpperCase() + method.brand.slice(1)
    : "Card";
  const exp =
    method.expMonth && method.expYear
      ? `${String(method.expMonth).padStart(2, "0")}/${String(method.expYear).slice(-2)}`
      : null;

  return (
    <div className="border-mist bg-paper rounded-card flex flex-col gap-3 border p-4 md:flex-row md:items-center md:justify-between">
      <div className="flex items-center gap-3">
        <div className="border-mist bg-bone-d/40 flex h-10 w-14 items-center justify-center rounded-card border">
          <span className="text-caption text-stone uppercase tracking-[1px]">
            {brandLabel.slice(0, 4)}
          </span>
        </div>
        <div>
          <p className="text-body text-ink font-medium">
            {brandLabel} ending {method.last4 ?? "••••"}
          </p>
          <p className="text-caption text-stone">
            {exp ? `Exp ${exp} · ` : ""}
            {method.provider}
            {method.isDefault && " · default"}
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        {!method.isDefault && (
          <form action={defaultAction}>
            <input type="hidden" name="paymentMethodId" value={method.id} />
            <button
              type="submit"
              disabled={defaultPending}
              className="border-mist text-body-sm hover:border-ink rounded-card border px-3 py-1.5 disabled:opacity-50"
            >
              Set default
            </button>
          </form>
        )}
        <form action={removeAction}>
          <input type="hidden" name="paymentMethodId" value={method.id} />
          <button
            type="submit"
            disabled={removePending}
            className="text-body-sm text-madder hover:bg-madder-l rounded-card px-3 py-1.5 disabled:opacity-50"
          >
            Remove
          </button>
        </form>
      </div>
    </div>
  );
}
