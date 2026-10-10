import { desc, inArray } from "drizzle-orm";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { Card } from "@/components/ui/Card";
import { runEscrowReleaseNow, runPayoutBatchNow } from "@/lib/admin/payout-actions";
import { runEarningsSweepNow, runRepriceNow } from "@/lib/admin/system-actions";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs } from "@/lib/db/schema";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/i18n/format";

export const metadata = { title: "System — Admin", robots: { index: false, follow: false } };

/**
 * /admin/system — what this deployment is wired to, whether the daily jobs
 * can run, and buttons to run them now. Everything here is idempotent.
 */
export default async function AdminSystemPage() {
  await requireAdmin("/admin/system");
  const recentRuns = await db
    .select({
      id: auditLogs.id,
      action: auditLogs.action,
      createdAt: auditLogs.createdAt,
    })
    .from(auditLogs)
    .where(
      inArray(auditLogs.action, [
        "escrow.release_run",
        "payout.batch_run",
        "pricing.catalogue_repriced",
        "ambassador.earnings_sweep",
      ]),
    )
    .orderBy(desc(auditLogs.createdAt))
    .limit(10);

  const checks: Array<{ label: string; value: string; ok: boolean; hint?: string }> = [
    {
      label: "Payments",
      value: env.PAYMENT_PROVIDER,
      ok: env.PAYMENT_PROVIDER !== "mock" || env.NODE_ENV !== "production",
      hint: env.PAYMENT_PROVIDER === "mock" ? "Test mode — no real money is taken." : undefined,
    },
    {
      label: "Seller payouts",
      value:
        env.PAYOUT_PROVIDER === "razorpayx" ? "RazorpayX (automatic)" : "Manual bank transfers",
      ok: true,
      hint:
        env.PAYOUT_PROVIDER === "razorpayx"
          ? undefined
          : "Pay from Payouts → record the UTR. Set PAYOUT_PROVIDER=razorpayx to automate.",
    },
    {
      label: "Shipping rates",
      value: env.LOGISTICS_PROVIDER === "mock" ? "haat rate card" : env.LOGISTICS_PROVIDER,
      ok: true,
    },
    {
      label: "Scheduled jobs (CRON_SECRET)",
      value: env.CRON_SECRET ? "set" : "missing",
      ok: Boolean(env.CRON_SECRET) || env.NODE_ENV !== "production",
      hint: env.CRON_SECRET
        ? "vercel.json runs /api/v1/cron/daily once a day."
        : "Without it the daily job is refused in production — escrow won't release on its own.",
    },
    {
      label: "Email",
      value: env.RESEND_API_KEY ? "Resend" : "not configured",
      ok: Boolean(env.RESEND_API_KEY),
    },
    { label: "Background jobs", value: env.JOBS_ENABLED ? "BullMQ" : "inline", ok: true },
  ];

  return (
    <div className="flex flex-col gap-8">
      <header>
        <p className="text-label text-stone uppercase tracking-[2px]">Settings</p>
        <h1 className="font-serif text-h1 mt-1">System</h1>
      </header>

      <Card inset="none">
        <ul className="divide-mist divide-y">
          {checks.map((c) => (
            <li
              key={c.label}
              className="flex flex-wrap items-baseline justify-between gap-2 p-4 text-body-sm"
            >
              <span className="text-ink">{c.label}</span>
              <span className="text-end">
                <span className={c.ok ? "text-sage" : "text-brick"}>{c.value}</span>
                {c.hint && <span className="text-caption text-stone block">{c.hint}</span>}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <section>
        <h2 className="font-serif text-h3 mb-3">Run now</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <p className="text-body-sm text-ink mb-2">
              Release escrow that's past its date (delivered + the buyer's window).
            </p>
            <ActionForm action={runEscrowReleaseNow}>
              <SubmitButton variant="secondary" pendingLabel="Releasing…">
                Release due escrow
              </SubmitButton>
            </ActionForm>
          </Card>
          <Card>
            <p className="text-body-sm text-ink mb-2">
              Send automated seller payouts (RazorpayX only).
            </p>
            <ActionForm action={runPayoutBatchNow}>
              <SubmitButton variant="secondary" pendingLabel="Running…">
                Run payout pass
              </SubmitButton>
            </ActionForm>
          </Card>
          <Card>
            <p className="text-body-sm text-ink mb-2">
              Make every list price match the current margin.
            </p>
            <ActionForm action={runRepriceNow}>
              <SubmitButton variant="secondary" pendingLabel="Repricing…">
                Reprice catalogue
              </SubmitButton>
            </ActionForm>
          </Card>
          <Card>
            <p className="text-body-sm text-ink mb-2">
              Confirm ambassador earnings whose escrow released.
            </p>
            <ActionForm action={runEarningsSweepNow}>
              <SubmitButton variant="secondary" pendingLabel="Sweeping…">
                Confirm earnings
              </SubmitButton>
            </ActionForm>
          </Card>
        </div>
      </section>

      <section>
        <h2 className="font-serif text-h3 mb-3">Recent manual runs</h2>
        {recentRuns.length === 0 ? (
          <p className="text-body-sm text-stone">None yet.</p>
        ) : (
          <Card inset="none">
            <ul className="divide-mist text-body-sm divide-y">
              {recentRuns.map((r) => (
                <li key={r.id} className="flex justify-between gap-2 p-3">
                  <span className="font-mono">{r.action}</span>
                  <span className="text-stone">
                    {formatDate(r.createdAt, { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}
