import Link from "next/link";
import { StartOnboardingForm } from "@/components/field-rep/StartOnboardingForm";
import { requireFieldRep } from "@/lib/auth/session";

export const metadata = { title: "Start a new onboarding" };

export default async function NewOnboardingPage() {
  await requireFieldRep();
  return (
    <div className="max-w-xl">
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">New onboarding</p>
      <h1 className="font-serif text-h1 mb-3">Who are we starting today?</h1>
      <p className="text-body text-stone mb-8">
        The minimum to get going: the seller's name, email, and phone. Aadhaar OTP goes to that
        phone — not yours.
      </p>

      <div className="rounded-card border-mist bg-paper border p-5 md:p-6">
        <StartOnboardingForm />
      </div>

      <p className="text-caption text-stone mt-6">
        <Link href="/field-rep" className="underline-offset-4 hover:underline">
          ← Back to onboardings
        </Link>
      </p>
    </div>
  );
}
