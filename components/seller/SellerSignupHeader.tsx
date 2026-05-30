"use client";

/**
 * Seller-signup header — wordmark + "Step N of 5" + a 5-segment progress bar.
 *
 * Design System v2 §10 S-01: completed segments in ink, current in madder,
 * remaining in mist. Derives the active step from the pathname so step pages
 * stay clean (no need to pass a step number).
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "@/components/brand/Wordmark";

export const SELLER_SIGNUP_STEPS = [
  { slug: "account", label: "Account" },
  { slug: "business", label: "Business" },
  { slug: "identity", label: "Identity" },
  { slug: "gst", label: "GST / IEC" },
  { slug: "bank", label: "Bank" },
] as const;

export function SellerSignupHeader() {
  const pathname = usePathname();
  const activeSlug = pathname.split("/").pop() ?? "account";
  const isComplete = activeSlug === "complete";
  const activeIndex = isComplete
    ? SELLER_SIGNUP_STEPS.length
    : Math.max(
        0,
        SELLER_SIGNUP_STEPS.findIndex((s) => s.slug === activeSlug),
      );
  const stepNumber = Math.min(activeIndex + 1, SELLER_SIGNUP_STEPS.length);
  const total = SELLER_SIGNUP_STEPS.length;

  return (
    <header className="border-mist border-b">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5 md:px-8">
        <Link href="/" aria-label="haat home">
          <Wordmark variant="full" size={28} />
        </Link>
        <span className="text-body-sm text-stone font-mono">
          {isComplete ? "Done" : `Step ${stepNumber} of ${total}`}
        </span>
      </div>

      {/* 5-segment progress bar */}
      <div
        className="mx-auto flex max-w-5xl gap-1.5 px-6 pb-4 md:px-8"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={stepNumber}
        aria-label={
          isComplete
            ? "Onboarding complete"
            : `Step ${stepNumber} of ${total}: ${SELLER_SIGNUP_STEPS[activeIndex]?.label ?? ""}`
        }
      >
        {SELLER_SIGNUP_STEPS.map((step, i) => {
          const state = isComplete
            ? "done"
            : i < activeIndex
              ? "done"
              : i === activeIndex
                ? "current"
                : "upcoming";
          return (
            <div key={step.slug} className="flex flex-1 flex-col gap-1.5">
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
    </header>
  );
}
