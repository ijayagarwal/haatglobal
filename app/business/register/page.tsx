import Link from "next/link";
import { RegisterForm } from "./RegisterForm";

export const metadata = {
  title: "Create a business account",
  robots: { index: false, follow: false },
};

/**
 * /business/register — Plan P5.C016.
 *
 * One-page form to register a procurement account: business name,
 * country, registration number, optional website, business email.
 * The wizard (P5.C017) at /business/onboarding picks up after this
 * with the sourcing-interests questions.
 */
export default function BusinessRegisterPage() {
  return (
    <main className="mx-auto max-w-[640px] px-6 py-12 md:px-8 md:py-16">
      <Link
        href="/b2b"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to haat trade
      </Link>

      <header className="mb-8">
        <p className="text-label text-indigo mb-3 uppercase tracking-[2px]">haat trade</p>
        <h1 className="font-serif text-display text-ink leading-[1.05] tracking-[-1px]">
          Source authentically, at scale.
        </h1>
        <p className="text-body text-stone mt-3">
          A business account unlocks RFQ submission, side-by-side quote comparison, and the $1
          sample-order economy. Takes 90 seconds to set up.
        </p>
      </header>

      <RegisterForm />
    </main>
  );
}
