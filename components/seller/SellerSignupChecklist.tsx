/**
 * "What you'll need" — sticky right-rail reassurance card shown throughout
 * seller signup. Design System v2 §10 S-01 / Build Spec §7.1.
 *
 * Static: it tells the seller what to have ready before they begin, lowering
 * the anxiety of a multi-step form. Progress itself is shown by the header bar.
 */

import { Bank, Camera, Clock, IdentificationCard } from "@phosphor-icons/react/dist/ssr";

const ITEMS = [
  {
    Icon: IdentificationCard,
    label: "A government ID",
    detail: "Aadhaar (60-second OTP) or PAN + a cancelled cheque.",
  },
  {
    Icon: Bank,
    label: "A bank account",
    detail: "Where we'll send your payouts — in INR.",
  },
  {
    Icon: Camera,
    label: "A few product photos",
    detail: "Even phone photos work. Our AI does the rest.",
  },
  {
    Icon: Clock,
    label: "About 10 minutes",
    detail: "You can save and finish later.",
  },
] as const;

export function SellerSignupChecklist() {
  return (
    <aside className="bg-bone-d border-mist rounded-card border p-6">
      <h2 className="text-label text-stone mb-4 uppercase">What you'll need</h2>
      <ul className="flex flex-col">
        {ITEMS.map((item, i) => (
          <li key={item.label} className={`flex gap-3 py-3 ${i > 0 ? "border-mist border-t" : ""}`}>
            <span className="bg-paper border-mist text-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-input border">
              <item.Icon size={18} weight="regular" aria-hidden />
            </span>
            <div>
              <p className="text-body-sm text-ink font-medium">{item.label}</p>
              <p className="text-caption text-stone">{item.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
}
