import { CheckCircle, MapPin, Tag } from "@phosphor-icons/react/dist/ssr";

/**
 * "Why haat?" — Design System v2 §09 B-01 section 7. Three quiet value props,
 * each a single line drawing in ink (Phosphor icons stand in). Trust shown,
 * not told.
 */

const PILLARS = [
  {
    Icon: CheckCircle,
    title: "Every seller verified",
    body: "ID, business, and bank checks before a single listing goes live. GI Tag claims are stamped only when the official registry confirms them.",
  },
  {
    Icon: Tag,
    title: "One price, all included",
    body: "The number you see is the number you pay. Shipping, duties, and taxes are baked in. No surprises at your door.",
  },
  {
    Icon: MapPin,
    title: "Made in India, by hand",
    body: "Every product is made in India. No dropshipping, no resold goods, no exceptions — just craft, sent to your city.",
  },
] as const;

export function WhyHaat() {
  return (
    <section className="bg-bone-d border-mist border-y">
      <div className="mx-auto max-w-[1280px] px-6 py-20 md:px-8">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-3">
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
