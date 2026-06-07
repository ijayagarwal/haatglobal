import type { Metadata } from "next";
import { Card } from "@/components/ui/Card";
import { snapshotFlags } from "@/lib/flags";

export const metadata: Metadata = {
  title: "Status",
  description: "Current operational status of haat.",
  robots: { index: false, follow: true },
};

// Always render fresh — flags + provider env reads should be
// realtime, not cached behind ISR.
export const dynamic = "force-dynamic";

/**
 * /status — Plan P6.C073.
 *
 * Single-page operational status. At MVP this reads:
 *
 *   • Service health (always "all systems operational" unless
 *     the page itself fails to render — Vercel + Supabase have
 *     their own status pages we link to).
 *   • Active feature flags — anything currently OFF is a
 *     known limited-feature mode (e.g. checkout disabled
 *     during an incident).
 *   • Payment + AI provider mode (mock vs real) so a buyer who
 *     suspects a payment hiccup can confirm we're on real keys.
 *
 * The Sentry-driven incident feed + uptime graph land
 * post-launch (BACKLOG); the file shape stays stable so
 * wiring those in is a swap, not a rewrite.
 */
export default function StatusPage() {
  const flags = snapshotFlags();
  const flagsOff = flags.filter((f) => !f.enabled);
  const allOn = flagsOff.length === 0;

  const paymentProvider = process.env.PAYMENT_PROVIDER ?? "mock";
  const payoutProvider = process.env.PAYOUT_PROVIDER ?? "mock";
  const logisticsProvider = process.env.LOGISTICS_PROVIDER ?? "mock";
  const kycProvider = process.env.KYC_PROVIDER ?? "mock";

  return (
    <main className="mx-auto max-w-[720px] px-6 py-16 md:px-8 md:py-24">
      <p className="text-label text-stone mb-3 uppercase tracking-[2px]">Status</p>
      <h1 className="font-serif text-h1 mb-3">
        {allOn ? "All systems operational." : "Limited features."}
      </h1>
      <p className="text-body text-stone mb-12 max-w-prose">
        Live snapshot of haat's operational posture. If you're hitting an error, please email{" "}
        <a href="mailto:jay@ganges.world" className="text-ink underline underline-offset-4">
          jay@ganges.world
        </a>
        .
      </p>

      <Card>
        <h2 className="font-serif text-h3 mb-3">Service health</h2>
        <ul className="flex flex-col gap-1.5">
          <Row label="Web" tone="sage" value="Operational" />
          <Row
            label="Database (Supabase)"
            tone="stone"
            value="See status.supabase.com"
            href="https://status.supabase.com"
          />
          <Row
            label="Hosting (Vercel)"
            tone="stone"
            value="See vercel-status.com"
            href="https://www.vercel-status.com"
          />
        </ul>
      </Card>

      <Card className="mt-6">
        <h2 className="font-serif text-h3 mb-3">Integrations</h2>
        <ul className="flex flex-col gap-1.5">
          <Row label="Payments" tone="stone" value={paymentProvider} />
          <Row label="Payouts" tone="stone" value={payoutProvider} />
          <Row label="Logistics" tone="stone" value={logisticsProvider} />
          <Row label="KYC" tone="stone" value={kycProvider} />
        </ul>
        <p className="text-caption text-stone mt-4">
          <strong>mock</strong> is the development simulator; real provider keys flip these values
          once the soft-launch env block is filled in.
        </p>
      </Card>

      <Card className="mt-6">
        <h2 className="font-serif text-h3 mb-3">Feature flags</h2>
        {allOn ? (
          <p className="text-body-sm text-stone">Every feature flag is currently on.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {flagsOff.map((f) => (
              <li key={f.key} className="text-body-sm">
                <span className="text-madder font-mono">{f.key}</span>
                <span className="text-stone"> — {f.description}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </main>
  );
}

function Row({
  label,
  value,
  tone,
  href,
}: {
  label: string;
  value: string;
  tone: "sage" | "stone" | "madder";
  href?: string;
}) {
  const dotClass = tone === "sage" ? "bg-sage" : tone === "madder" ? "bg-madder" : "bg-stone";
  const inner = <span className="text-body-sm text-stone">{value}</span>;
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="text-body text-ink flex items-center gap-2">
        <span aria-hidden className={`inline-block h-2 w-2 rounded-full ${dotClass}`} />
        {label}
      </span>
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="text-body-sm text-stone hover:text-ink underline underline-offset-4"
        >
          {value}
        </a>
      ) : (
        inner
      )}
    </li>
  );
}
