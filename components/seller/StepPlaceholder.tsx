import Link from "next/link";
import { Button } from "@/components/ui/Button";

/**
 * Placeholder for seller-signup steps whose full implementation lands in
 * Phase 2 (business basics, identity/KYC, GST/IEC, bank). Keeps the flow
 * navigable end-to-end during Phase 1 so the shell + progress can be verified.
 */
export function StepPlaceholder({
  title,
  description,
  nextHref,
  nextLabel = "Continue →",
  backHref,
}: {
  title: string;
  description: string;
  nextHref?: string;
  nextLabel?: string;
  backHref?: string;
}) {
  return (
    <div>
      <h1 className="font-serif text-h1 mb-2">{title}</h1>
      <p className="text-body text-stone mb-8">{description}</p>

      <div className="border-mist bg-bone-d text-stone text-body-sm rounded-card border border-dashed p-6">
        This step's full form arrives in Phase 2 (KYC, GST/IEC, and bank verification wire up to
        their providers there). The flow is navigable now so the shell and progress can be verified.
      </div>

      <div className="mt-8 flex items-center gap-3">
        {backHref && (
          <Button asChild variant="secondary">
            <Link href={backHref}>← Back</Link>
          </Button>
        )}
        {nextHref && (
          <Button asChild>
            <Link href={nextHref}>{nextLabel}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
