import type { Metadata } from "next";
import Link from "next/link";
import { getProfile } from "@/lib/auth/session";
import { siteInfo } from "@/lib/site-info";
import { ContactForm } from "./ContactForm";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/help/contact` },
  title: "Contact support",
  robots: { index: false, follow: false },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /help/contact — Plan P5.C082-083.
 *
 * Contact form with AI tier-1 deflection. The client component
 * captures the question first, runs deflectWithAi via a server
 * action, shows the suggested articles + Claude's short answer
 * (if any). The user can then accept the AI answer + close the
 * loop, or fall through to creating a ticket.
 *
 * Prefills the message body from ?q= so a buyer arriving from
 * the "no results" empty state doesn't retype.
 */
export default async function ContactPage({ searchParams }: { searchParams: SearchParams }) {
  const profile = await getProfile();
  const raw = await searchParams;
  const q = typeof raw.q === "string" ? raw.q : "";

  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-20">
      <Link
        href="/help"
        className="text-body-sm text-stone hover:text-ink mb-6 inline-block underline-offset-4 hover:underline"
      >
        ← Back to help
      </Link>

      <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Contact</p>
      <h1 className="font-serif text-display text-ink mb-4 leading-[1.05] tracking-[-1.5px]">
        Open a ticket.
      </h1>
      <p className="text-body text-stone mb-10 max-w-prose">
        Tell us what's going on. Our AI checks the help library first — if there's already an
        answer, you'll see it instantly. If not, a person on our team writes back within a business
        day.
      </p>

      <ContactForm
        defaultEmail={profile?.email ?? ""}
        defaultName={profile?.name ?? ""}
        defaultBody={q}
      />
    </main>
  );
}
