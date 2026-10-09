import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card } from "@/components/ui/Card";
import { resetShippingSettings, saveShippingSettings } from "@/lib/admin/settings-actions";
import { requireAdmin } from "@/lib/auth/session";
import { convertInrMinor, staticFxSnapshot } from "@/lib/fx/rates";
import type { Currency } from "@/lib/fx/types";
import { formatCurrency } from "@/lib/i18n/format";
import { MOCK_DUTY_PROFILES } from "@/lib/integrations/duty/mock";
import { quoteRateFromCard } from "@/lib/integrations/logistics/mock";
import { getSettings } from "@/lib/settings";
import { DEFAULT_SHIPPING, type ShippingTariff } from "@/lib/settings/schema";

export const metadata = {
  title: "Shipping rates — Admin",
  robots: { index: false, follow: false },
};

const NAMES: Record<string, string> = {
  US: "United States",
  GB: "United Kingdom",
  AE: "UAE",
  CA: "Canada",
  AU: "Australia",
  SG: "Singapore",
  DE: "Germany",
  FR: "France",
  IN: "India (domestic)",
  ROW: "Rest of world (“Other” at checkout)",
};
const LOCAL_CURRENCY: Record<string, Currency> = {
  US: "USD",
  GB: "GBP",
  AE: "AED",
  CA: "CAD",
  AU: "AUD",
  SG: "SGD",
  DE: "EUR",
  FR: "EUR",
  IN: "INR",
  ROW: "USD",
};
const SAMPLE_WEIGHTS = [250, 500, 1000, 2000, 5000];

/**
 * /admin/settings/shipping — the rate card checkout charges.
 *
 * Sellers book their own couriers today, so this card IS what buyers pay for
 * shipping (and what's passed through to the seller). Edit a row, save, and
 * checkout uses it within seconds. The matrix shows exactly what a buyer is
 * charged for common parcel weights.
 */
export default async function AdminShippingRatesPage() {
  await requireAdmin("/admin/settings/shipping");
  const card = await getSettings("shipping");
  const fx = staticFxSnapshot();
  const rows: Array<[string, ShippingTariff]> = [
    ...Object.keys(DEFAULT_SHIPPING.rates).map(
      (c) => [c, card.rates[c] ?? DEFAULT_SHIPPING.rates[c]] as [string, ShippingTariff],
    ),
    ["ROW", card.restOfWorld],
  ];
  const isDefault = JSON.stringify(card) === JSON.stringify(DEFAULT_SHIPPING);
  const cell =
    "border-mist bg-paper focus:border-ink w-24 rounded-xs border px-2 py-1.5 text-body-sm tabular-nums outline-none";

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label text-stone uppercase tracking-[2px]">Settings</p>
          <h1 className="font-serif text-h1 mt-1">Shipping rates</h1>
          <p className="text-body-sm text-stone mt-2 max-w-prose">
            What checkout charges per seller parcel: a price for the first 500 g, plus a price for
            each further 500 g (or part of it). One parcel per seller in a cart. The amount is
            passed through to the seller, who books the courier.
            {isDefault ? " You're on the launch rate card." : " Customised."}
          </p>
        </div>
        <a
          href="/admin/settings/shipping/export"
          className="border-ink text-ink hover:bg-bone-d inline-flex h-9 items-center rounded-card border px-3 text-[13px]"
        >
          Download rates (CSV)
        </a>
      </header>

      <ActionForm
        action={saveShippingSettings}
        confirm="Save the rate card? Checkout uses it immediately."
      >
        <Card inset="none">
          <div className="overflow-x-auto">
            <table className="text-body-sm w-full min-w-[640px]">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Destination</th>
                  <th className="p-3 text-start font-normal">First 500 g (₹)</th>
                  <th className="p-3 text-start font-normal">Each extra 500 g (₹)</th>
                  <th className="p-3 text-start font-normal">Delivery (business days)</th>
                </tr>
              </thead>
              <tbody className="divide-mist divide-y">
                {rows.map(([code, t]) => (
                  <tr key={code}>
                    <td className="p-3">
                      {NAMES[code] ?? code}
                      <span className="text-caption text-stone ms-2 font-mono">{code}</span>
                    </td>
                    <td className="p-3">
                      <input
                        name={`${code}.base`}
                        defaultValue={t.baseInr}
                        className={cell}
                        inputMode="numeric"
                        aria-label={`${code} first 500 g`}
                      />
                    </td>
                    <td className="p-3">
                      <input
                        name={`${code}.per500g`}
                        defaultValue={t.per500gInr}
                        className={cell}
                        inputMode="numeric"
                        aria-label={`${code} per extra 500 g`}
                      />
                    </td>
                    <td className="p-3">
                      <span className="inline-flex items-center gap-1">
                        <input
                          name={`${code}.etaMin`}
                          defaultValue={t.etaMin}
                          className={`${cell} w-16`}
                          inputMode="numeric"
                          aria-label={`${code} fastest`}
                        />
                        <span className="text-stone">–</span>
                        <input
                          name={`${code}.etaMax`}
                          defaultValue={t.etaMax}
                          className={`${cell} w-16`}
                          inputMode="numeric"
                          aria-label={`${code} slowest`}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-mist flex flex-wrap items-center justify-between gap-3 border-t p-4">
            <label className="text-body-sm flex items-center gap-2">
              Heaviest parcel
              <input
                name="maxWeightKg"
                defaultValue={card.maxWeightG / 1000}
                className={`${cell} w-20`}
                inputMode="decimal"
              />
              kg
            </label>
            <SubmitButton size="md" pendingLabel="Saving…">
              Save rate card
            </SubmitButton>
          </div>
        </Card>
      </ActionForm>

      <section>
        <h2 className="font-serif text-h3 mb-1">What a buyer pays</h2>
        <p className="text-body-sm text-stone mb-4">
          Shipping for one parcel at common weights, in rupees and the destination's currency.
          Weight is the listing's packed weight × quantity.
        </p>
        <Card inset="none">
          <div className="overflow-x-auto">
            <table className="text-body-sm w-full min-w-[720px]">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Destination</th>
                  {SAMPLE_WEIGHTS.map((w) => (
                    <th key={w} className="p-3 text-end font-normal">
                      {w >= 1000 ? `${w / 1000} kg` : `${w} g`}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-mist divide-y tabular-nums">
                {rows.map(([code]) => {
                  const cur = LOCAL_CURRENCY[code] ?? "USD";
                  return (
                    <tr key={code}>
                      <td className="p-3">{NAMES[code] ?? code}</td>
                      {SAMPLE_WEIGHTS.map((w) => {
                        const q = quoteRateFromCard(card, {
                          fromCountry: "IN",
                          toCountry: code === "ROW" ? "OTHER" : code,
                          weightG: w,
                          declaredValueInrMinor: 0,
                        });
                        if (!q.ok)
                          return (
                            <td key={w} className="text-stone p-3 text-end">
                              —
                            </td>
                          );
                        return (
                          <td key={w} className="p-3 text-end">
                            {formatCurrency(q.rate.amountInrMinor, "INR", { fromMinor: true })}
                            {cur !== "INR" && (
                              <span className="text-caption text-stone block">
                                {formatCurrency(
                                  convertInrMinor(q.rate.amountInrMinor, cur, fx),
                                  cur,
                                  { fromMinor: true },
                                )}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-1">Duties &amp; destination tax (read-only)</h2>
        <p className="text-body-sm text-stone mb-4">
          Collected at checkout so buyers aren't charged again at the door (DDP). These are
          estimates until a duty provider is connected; they're paid through to the seller with
          shipping so their courier can clear the parcel.
        </p>
        <Card inset="none">
          <div className="overflow-x-auto">
            <table className="text-body-sm w-full min-w-[560px]">
              <thead className="text-label text-stone border-mist border-b uppercase tracking-[1px]">
                <tr>
                  <th className="p-3 text-start font-normal">Destination</th>
                  <th className="p-3 text-end font-normal">VAT / GST</th>
                  <th className="p-3 text-end font-normal">Default duty</th>
                  <th className="p-3 text-start font-normal">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-mist divide-y">
                {Object.entries(MOCK_DUTY_PROFILES).map(([code, p]) => (
                  <tr key={code}>
                    <td className="p-3">{NAMES[code] ?? code}</td>
                    <td className="p-3 text-end tabular-nums">
                      {(p.vatRate * 100).toFixed((p.vatRate * 100) % 1 ? 1 : 0)}%
                    </td>
                    <td className="p-3 text-end tabular-nums">
                      {(p.defaultDuty * 100).toFixed((p.defaultDuty * 100) % 1 ? 1 : 0)}%
                    </td>
                    <td className="text-stone p-3 text-caption">
                      {code === "US"
                        ? "No duty or federal tax under the $800 de-minimis."
                        : (p.notes ?? []).join(" ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </section>

      {!isDefault && (
        <ActionForm action={resetShippingSettings} confirm="Reset every rate to the launch card?">
          <SubmitButton variant="secondary" pendingLabel="Resetting…">
            Reset to launch rates
          </SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
