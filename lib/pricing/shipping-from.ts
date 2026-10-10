import "server-only";

/**
 * The honest "shipping from" figure for a buyer.
 *
 * Product pages, the cart drawer and the homepage used to promise "Shipping
 * at haat starts from ₹250" — a constant that matched no destination on the
 * rate card (international shipping starts at ₹700, and ₹1,000 for the US),
 * so a US buyer was told "from $2.65" and charged about $10.60. This reads
 * the live rate card for the buyer's destination instead: the first-500 g
 * price to where they are, or — when we don't know where they are — the
 * cheapest international destination, which is then genuinely "from".
 */

import { getSettings } from "@/lib/settings";

export async function shippingFromInrMinor(country: string | null | undefined): Promise<number> {
  const card = await getSettings("shipping");
  if (country && card.rates[country]) return card.rates[country].baseInr * 100;
  if (country === "OTHER") return card.restOfWorld.baseInr * 100;
  const international = Object.entries(card.rates)
    .filter(([code]) => code !== "IN")
    .map(([, t]) => t.baseInr);
  return Math.min(card.restOfWorld.baseInr, ...international) * 100;
}
