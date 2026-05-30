/**
 * <ListingStepper /> — small 4-segment progress strip for the Quick AI flow.
 *
 * Visual: ink for done, madder for current, mist for upcoming — mirrors
 * the SellerSignupHeader pattern so the two onboarding journeys feel
 * familiar. Receives the current step explicitly (no client routing) so
 * server components can render the right state on first paint.
 */

const STEPS = [
  { key: "photos", label: "Photos" },
  { key: "describe", label: "Describe" },
  { key: "category", label: "Category" },
  { key: "generate", label: "Generate" },
] as const;

export type ListingStep = (typeof STEPS)[number]["key"];

export function ListingStepper({ active }: { active: ListingStep }) {
  const activeIndex = STEPS.findIndex((s) => s.key === active);
  return (
    <div
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={STEPS.length}
      aria-valuenow={activeIndex + 1}
      className="mx-auto mb-10 flex w-full max-w-xl gap-1.5"
    >
      {STEPS.map((step, i) => {
        const state = i < activeIndex ? "done" : i === activeIndex ? "current" : "upcoming";
        return (
          <div key={step.key} className="flex flex-1 flex-col gap-1.5">
            <span
              className={
                state === "done"
                  ? "bg-ink h-1 rounded-pill"
                  : state === "current"
                    ? "bg-madder h-1 rounded-pill"
                    : "bg-mist h-1 rounded-pill"
              }
            />
            <span
              className={`text-[11px] tracking-[0.3px] ${
                state === "upcoming" ? "text-stone" : "text-ink"
              } hidden md:block`}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export const LISTING_STEPS = STEPS;
