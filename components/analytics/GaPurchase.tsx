"use client";

/**
 * <GaPurchase /> — fires the GA4 `purchase` event once on the order
 * confirmation view. transaction_id = order number, so GA dedupes if the
 * buyer revisits; the parent additionally only renders this for a freshly
 * placed order (not on later tracking visits to the same URL).
 */

import { useEffect, useRef } from "react";
import { type GaItem, gaEvent } from "@/lib/analytics/ga";

export function GaPurchase({
  transactionId,
  value,
  currency,
  items,
}: {
  transactionId: string;
  value: number;
  currency: string;
  items: GaItem[];
}) {
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    gaEvent("purchase", { transaction_id: transactionId, value, currency, items });
  }, [transactionId, value, currency, items]);
  return null;
}
