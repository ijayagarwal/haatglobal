"use client";

import { useState } from "react";

/**
 * Tiny client form: pick YYYY-MM → submit GET to the download route.
 * The route streams the PDF back with `Content-Disposition:
 * attachment`, so the buyer's browser downloads it without a
 * navigation.
 */
export function MonthlyStatementForm() {
  const now = new Date();
  const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const [month, setMonth] = useState(defaultMonth);

  return (
    <form
      action="/api/v1/seller/monthly-statement"
      method="get"
      className="flex flex-col gap-3 md:flex-row md:items-end"
    >
      <label className="text-body-sm text-stone flex-1">
        Month
        <input
          type="month"
          name="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          required
          className="border-mist bg-paper focus:border-ink text-body mt-1 w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <button
        type="submit"
        className="bg-ink text-paper hover:bg-ink/90 inline-flex items-center justify-center self-start rounded-card px-5 py-2.5 text-body-sm font-medium transition-colors"
      >
        Download PDF
      </button>
    </form>
  );
}
