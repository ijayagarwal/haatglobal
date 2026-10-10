import "server-only";

/**
 * The delivery promise a product page makes — the same numbers checkout
 * quotes: dispatch time (ready stock within 3 business days; made to order
 * 2–4 weeks, said in words by the card) plus the rate card's transit days
 * to the buyer's country.
 */

import { countryName } from "@/components/buyer/browse/labels";
import type { DeliveryEstimate } from "@/components/buyer/product/DeliveryReturns";
import { tariffFor } from "@/lib/integrations/logistics/mock";
import { getSettings } from "@/lib/settings";

/** "the US" / "the UK" / "Canada" — reads naturally after "to". */
export function destinationName(code: string): string {
  const withArticle: Record<string, string> = { US: "the US", GB: "the UK", AE: "the UAE" };
  return withArticle[code] ?? countryName(code);
}

export async function deliveryEstimateFor(
  country: string,
  madeToOrder: boolean,
): Promise<DeliveryEstimate> {
  const tariff = tariffFor(await getSettings("shipping"), country);
  return {
    madeToOrder,
    etaMin: tariff.etaMin,
    etaMax: tariff.etaMax,
    countryName: destinationName(country),
  };
}
