import Link from "next/link";
import { Wordmark } from "@/components/brand/Wordmark";
import { requireFieldRep } from "@/lib/auth/session";

/**
 * /field-rep surface shell.
 *
 * Hard-gated to users with type=field_rep at the layout level — every page
 * under this route inherits the gate. Rep work has a different visual
 * register from the buyer/seller surfaces: ink top bar with the wordmark
 * inverted, a single max-width content column. Quiet, utilitarian.
 *
 * Audit-log notice in the footer is deliberate — reps act on sellers'
 * behalf and the system is transparent about it.
 */
export default async function FieldRepLayout({ children }: { children: React.ReactNode }) {
  const rep = await requireFieldRep();

  return (
    <div className="bg-bone text-ink flex min-h-screen flex-col">
      <header className="bg-ink text-paper border-b border-paper/10">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4 md:px-8">
          <Link href="/field-rep" className="flex items-center gap-3">
            <Wordmark variant="full" size={24} className="text-paper" />
            <span className="text-caption uppercase tracking-[2px] text-paper/70">Field rep</span>
          </Link>
          <span className="text-caption font-mono text-paper/70">
            {rep.name ?? rep.email ?? "Rep"}
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10 md:px-8">{children}</main>

      <footer className="border-mist border-t">
        <div className="mx-auto max-w-4xl px-6 py-5 md:px-8">
          <p className="text-caption text-stone">
            Every action you take here is audit-logged with your id, IP, and the seller you're
            acting on. Aadhaar OTPs are delivered to the seller's phone, never yours — the system
            enforces it server-side.
          </p>
        </div>
      </footer>
    </div>
  );
}
