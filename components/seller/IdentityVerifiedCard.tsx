import { CheckCircle } from "@phosphor-icons/react/dist/ssr";

/**
 * Sage success card shown once the seller's identity is verified.
 * Server component — no interactivity. Stays minimal on purpose; the page
 * carries the heading + Continue CTA.
 */
export function IdentityVerifiedCard({ via, masked }: { via: "aadhaar" | "pan"; masked: string }) {
  return (
    <div className="border-sage/40 bg-sage-l rounded-card flex items-start gap-3 border p-5">
      <CheckCircle size={24} weight="fill" className="text-sage shrink-0" />
      <div>
        <p className="text-body text-ink">
          {via === "aadhaar" ? "Aadhaar verified" : "PAN verified"} ·{" "}
          <span className="font-mono text-caption">{masked}</span>
        </p>
        <p className="text-caption text-stone mt-1">
          We don't store the full number. Only the masked form is ever visible.
        </p>
      </div>
    </div>
  );
}
