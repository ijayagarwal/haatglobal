/**
 * GET /admin/settings/shipping/export — the live rate card and the price a
 * buyer pays at common weights, as CSV for analysis in a spreadsheet.
 */

import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { quoteRateFromCard } from "@/lib/integrations/logistics/mock";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const LOCAL: Record<string, Currency> = {
  US: "USD",
  GB: "GBP",
  AE: "AED",
  CA: "CAD",
  AU: "AUD",
  SG: "SGD",
  DE: "EUR",
  FR: "EUR",
  IN: "INR",
  OTHER: "USD",
};
const WEIGHTS = [250, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000];

export async function GET() {
  await requireAdmin("/admin/settings/shipping");
  const card = await getSettings("shipping");
  const fx = staticFxSnapshot();
  const destinations = [...Object.keys(card.rates), "OTHER"];

  const lines = [
    [
      "destination",
      "first_500g_inr",
      "per_extra_500g_inr",
      "eta_min_days",
      "eta_max_days",
      ...WEIGHTS.flatMap((w) => [`${w}g_inr`, `${w}g_local`]),
      "local_currency",
    ].join(","),
  ];
  for (const code of destinations) {
    const t = code === "OTHER" ? card.restOfWorld : card.rates[code];
    const cur = LOCAL[code] ?? "USD";
    const cells = WEIGHTS.flatMap((w) => {
      const q = quoteRateFromCard(card, {
        fromCountry: "IN",
        toCountry: code,
        weightG: w,
        declaredValueInrMinor: 0,
      });
      if (!q.ok) return ["", ""];
      return [
        (q.rate.amountInrMinor / 100).toFixed(2),
        (convertInrMinor(q.rate.amountInrMinor, cur, fx) / 100).toFixed(2),
      ];
    });
    lines.push([code, t.baseInr, t.per500gInr, t.etaMin, t.etaMax, ...cells, cur].join(","));
  }

  return new NextResponse(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="haat-shipping-rates.csv"`,
      "cache-control": "no-store, private",
    },
  });
}
