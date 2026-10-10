/**
 * GET /admin/payouts/export — ready-to-pay balances as a bank bulk-transfer
 * CSV (beneficiary, account number, IFSC, amount, narration).
 *
 * Most Indian business banking portals accept a CSV of exactly these columns
 * for NEFT/IMPS bulk payments. Pay from the file, then record each transfer's
 * UTR on /admin/payouts — recording is what marks the money paid; exporting
 * changes nothing.
 *
 * The file carries full account numbers, so: admin-only, never cached, and
 * every export is audit-logged with who pulled it.
 */

import { eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { decryptField } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { auditLogs, bankAccounts, sellers, users } from "@/lib/db/schema";
import { loadLedgerHolds } from "@/lib/payouts/ledger";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  // Neutralise spreadsheet formula injection, then quote.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  const admin = await requireAdmin("/admin/payouts");

  const ready = (await loadLedgerHolds({ unpaidOnly: true })).filter((h) => h.stage === "ready");
  const bySeller = new Map<string, { amount: number; orders: string[] }>();
  for (const h of ready) {
    const cur = bySeller.get(h.sellerId) ?? { amount: 0, orders: [] };
    cur.amount += h.payout.payoutInrMinor;
    cur.orders.push(h.orderNumber);
    bySeller.set(h.sellerId, cur);
  }
  const sellerIds = Array.from(bySeller.keys());

  const rows =
    sellerIds.length === 0
      ? []
      : await db
          .select({
            id: sellers.id,
            businessName: sellers.businessName,
            email: users.email,
            phone: users.phone,
            holder: bankAccounts.accountHolderName,
            verifiedName: bankAccounts.verifiedName,
            ifsc: bankAccounts.ifsc,
            bankName: bankAccounts.bankName,
            accountNumberEncrypted: bankAccounts.accountNumberEncrypted,
          })
          .from(sellers)
          .leftJoin(users, eq(users.id, sellers.userId))
          .leftJoin(bankAccounts, eq(bankAccounts.id, sellers.bankAccountId))
          .where(inArray(sellers.id, sellerIds));

  const date = new Date().toISOString().slice(0, 10);
  const header = [
    "Beneficiary Name",
    "Account Number",
    "IFSC",
    "Bank",
    "Amount (INR)",
    "Narration",
    "Seller",
    "Email",
    "Phone",
    "Orders",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const r of rows) {
    const bucket = bySeller.get(r.id);
    if (!bucket) continue;
    let account = "";
    if (r.accountNumberEncrypted) {
      try {
        account = decryptField(r.accountNumberEncrypted);
      } catch {
        account = "DECRYPT_FAILED";
      }
    }
    lines.push(
      [
        r.verifiedName ?? r.holder ?? "",
        account,
        r.ifsc ?? "",
        r.bankName ?? "",
        (bucket.amount / 100).toFixed(2),
        `haat earnings ${date}`,
        r.businessName ?? "",
        r.email ?? "",
        r.phone ?? "",
        bucket.orders.join(" "),
      ]
        .map(csvCell)
        .join(","),
    );
  }

  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "payout.export_bank_file",
    payload: {
      sellers: rows.length,
      totalInrMinor: ready.reduce((s, h) => s + h.payout.payoutInrMinor, 0),
    },
  });

  return new NextResponse(`${lines.join("\r\n")}\r\n`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="haat-payouts-${date}.csv"`,
      "cache-control": "no-store, private",
    },
  });
}
