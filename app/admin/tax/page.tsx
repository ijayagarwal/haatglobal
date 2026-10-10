import { and, gte, lt, sql } from "drizzle-orm";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { taxLedger } from "@/lib/db/schema";
import { formatCurrency } from "@/lib/i18n/format";
import { Gstr8DownloadForm } from "./Gstr8DownloadForm";

export const metadata = { title: "Tax — GSTR-8" };

/**
 * /admin/tax — Plan P4.C077.
 *
 * Two surfaces:
 *   • Current-month summary: total taxable supply value + TCS accrued
 *     (read straight from the tax_ledger table).
 *   • GSTR-8 CSV download for any selected month.
 *
 * The CA / ops uploads the CSV to the GSTN portal by the 10th of the
 * following month (statutory deadline) and stamps `tax_ledger.remittedAt`
 * via a future admin action.
 */
export default async function AdminTaxPage() {
  // Page-level check: layouts don't re-run on client navigation, so the
  // layout's requireAdmin alone doesn't guard this page's data.
  await requireAdmin("/admin/tax");
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  const [agg] = await db
    .select({
      taxableInrMinor: sql<number>`COALESCE(SUM(${taxLedger.taxableInrMinor}), 0)::bigint`,
      tcsInrMinor: sql<number>`COALESCE(SUM(${taxLedger.tcsInrMinor}), 0)::bigint`,
      rowCount: sql<number>`COUNT(*)::int`,
    })
    .from(taxLedger)
    .where(and(gte(taxLedger.accruedAt, start), lt(taxLedger.accruedAt, end)));

  const monthLabel = start.toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const inr = (paise: number) => formatCurrency(paise, "INR", { fromMinor: true });

  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="font-serif text-h1">Tax — GSTR-8</h1>
        <p className="text-body-sm text-stone mt-2 max-w-prose">
          haat collects 1% TCS on every INR-supply via the marketplace. The CSV download below is
          shaped for upload to the GSTN portal (or hand-off to your CA). File by the 10th of the
          following month.
        </p>
      </header>

      <Card>
        <p className="text-label text-stone uppercase tracking-[1.5px] mb-2">{monthLabel} so far</p>
        <div className="grid grid-cols-3 gap-6">
          <div>
            <p className="text-caption text-stone">Supply value (INR)</p>
            <p className="font-serif text-h3 mt-1 tabular-nums">
              {inr(Number(agg?.taxableInrMinor ?? 0))}
            </p>
          </div>
          <div>
            <p className="text-caption text-stone">TCS accrued (1%)</p>
            <p className="font-serif text-h3 mt-1 tabular-nums">
              {inr(Number(agg?.tcsInrMinor ?? 0))}
            </p>
          </div>
          <div>
            <p className="text-caption text-stone">Rows</p>
            <p className="font-serif text-h3 mt-1 tabular-nums">{agg?.rowCount ?? 0}</p>
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="font-serif text-h3 mb-3">Download CSV</h2>
        <Gstr8DownloadForm />
      </Card>
    </div>
  );
}
