import { CheckCircle, MapPin, ShieldCheck, Tag } from "@phosphor-icons/react/dist/ssr";
import { resolveNavDestination } from "@/lib/preferences/country";
import { resolveCurrency } from "@/lib/preferences/currency";
import { formatShippingFrom } from "@/lib/pricing/display-price";
import { shippingFromInrMinor } from "@/lib/pricing/shipping-from";

/**
 * "Why haat?" — Design System v2 §09 B-01 section 7. Quiet value props, each
 * a single line drawing in ink (Phosphor icons stand in). Trust shown, not
 * told — including the buyer-protection promise (payment held until delivery).
 * The pricing pillar quotes the shipping floor in the buyer's currency so it
 * matches the CategoryPortals line two sections up.
 */

function pillars(shippingFrom: string) {
  return [
    {
      Icon: CheckCircle,
      title: "Every seller verified",
      body: "ID, business, and bank checks before a single listing goes live. GI Tag claims are stamped only when the official registry confirms them.",
    },
    {
      Icon: ShieldCheck,
      title: "Your money is safe",
      body: "Your payment is held securely by haat and released to the maker only after you confirm the piece arrived. If it never does, you're covered — that's the promise.",
    },
    {
      Icon: Tag,
      title: "Clear, honest pricing",
      body: `The price you browse is the price on the piece — everywhere. Shipping starts from ${shippingFrom}, and the full delivered total is itemised before you pay. No surprises at your door.`,
    },
    {
      Icon: MapPin,
      title: "Made in India, by hand",
      body: "Every product is made in India. No dropshipping, no resold goods, no exceptions — just craft, sent to your city.",
    },
  ] as const;
}

export async function WhyHaat() {
  const [currency, destination] = await Promise.all([resolveCurrency(), resolveNavDestination()]);
  const PILLARS = pillars(formatShippingFrom(currency, await shippingFromInrMinor(destination)));
  return (
    <section className="bg-bone-d border-mist border-y">
      <div className="mx-auto max-w-[1280px] px-6 py-20 md:px-8">
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((p) => (
            <div key={p.title}>
              <p.Icon size={28} weight="light" className="text-ink mb-4" aria-hidden />
              <h3 className="font-serif text-h3 mb-2">{p.title}</h3>
              <p className="text-body-sm text-stone max-w-xs">{p.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
