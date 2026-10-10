import "server-only";

/**
 * Seller monthly statement PDF — Plan P4.C073.
 *
 * A single sheet covering one calendar month. Order-level lines on
 * top (date, order #, currency, gross INR, commission, refund, net)
 * + a totals strip at the bottom. Brand matches the customs docs:
 * monochrome ink-on-bone, Fraunces title, austere.
 */

import { Document, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatDateIso, formatInr } from "./format";
import type { MonthlyStatementInput } from "./statement-types";
import type { GeneratedDoc } from "./types";

export function monthlyStatementFilename(sellerId: string, yearMonth: string): string {
  return `monthly-statement-${yearMonth}-${sellerId.slice(0, 8)}.pdf`;
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: "#F5F1EA",
    color: "#14110C",
    padding: 36,
    fontSize: 9,
    fontFamily: "Helvetica",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#14110C",
  },
  wordmark: { fontSize: 14, fontFamily: "Times-Roman", letterSpacing: -0.5 },
  title: { fontSize: 18, fontFamily: "Times-Roman", letterSpacing: 1 },
  meta: { textAlign: "right", fontSize: 9 },
  label: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#6B6358",
    marginBottom: 4,
  },
  party: { marginBottom: 18 },
  table: { marginTop: 6, borderTopWidth: 1, borderTopColor: "#14110C" },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: "#D1CBC0",
  },
  tableHeader: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#14110C",
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  colDate: { width: "12%" },
  colOrder: { width: "20%" },
  colBuyer: { width: "14%" },
  colGross: { width: "18%", textAlign: "right" },
  colFee: { width: "14%", textAlign: "right" },
  colRefund: { width: "10%", textAlign: "right" },
  colNet: { width: "12%", textAlign: "right" },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  totalRowFinal: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 6,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: "#14110C",
    fontFamily: "Times-Roman",
    fontSize: 12,
  },
  totalsBlock: {
    alignSelf: "flex-end",
    width: "45%",
    marginTop: 12,
  },
  footer: {
    marginTop: 24,
    paddingTop: 12,
    borderTopWidth: 0.5,
    borderTopColor: "#D1CBC0",
    fontSize: 8,
    color: "#6B6358",
  },
});

function StatementDocument({ input }: { input: MonthlyStatementInput }) {
  const monthLabel = new Date(`${input.yearMonth}-01T00:00:00Z`).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const ratePct = (input.commissionBps / 100).toFixed(input.commissionBps % 100 === 0 ? 0 : 1);

  return (
    <Document
      title={`Monthly statement ${input.yearMonth} — ${input.sellerBusinessName}`}
      author="haat"
      subject="Seller monthly statement"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.wordmark}>haat</Text>
            <Text style={{ marginTop: 8, fontSize: 8, color: "#6B6358" }}>
              Seller statement · INR ledger
            </Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.title}>{monthLabel}</Text>
            <Text style={{ marginTop: 6 }}>
              {formatDateIso(input.rangeStart)} → {formatDateIso(input.rangeEnd)}
            </Text>
          </View>
        </View>

        <View style={styles.party}>
          <Text style={styles.label}>Seller</Text>
          <Text style={{ fontFamily: "Times-Roman", fontSize: 12 }}>
            {input.sellerBusinessName}
          </Text>
          <Text style={{ fontSize: 9, color: "#6B6358", marginTop: 2 }}>
            Seller id: {input.sellerId}
          </Text>
        </View>

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colDate}>Date</Text>
            <Text style={styles.colOrder}>Order</Text>
            <Text style={styles.colBuyer}>Buyer</Text>
            <Text style={styles.colGross}>Gross (INR)</Text>
            <Text style={styles.colFee}>haat fee</Text>
            <Text style={styles.colRefund}>Refunds</Text>
            <Text style={styles.colNet}>Net (INR)</Text>
          </View>
          {input.lines.length === 0 ? (
            <View style={styles.tableRow}>
              <Text style={{ width: "100%", color: "#6B6358", fontStyle: "italic" }}>
                No settled orders in this month.
              </Text>
            </View>
          ) : (
            input.lines.map((line) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: PDF render-once; lines never reorder.
              <View key={line.orderNumber} style={styles.tableRow}>
                <Text style={styles.colDate}>{formatDateIso(line.placedAt)}</Text>
                <Text style={styles.colOrder}>{line.orderNumber}</Text>
                <Text style={styles.colBuyer}>{line.buyerCountry}</Text>
                <Text style={styles.colGross}>{formatInr(line.grossInrMinor)}</Text>
                <Text style={styles.colFee}>{formatInr(line.commissionInrMinor)}</Text>
                <Text style={styles.colRefund}>
                  {line.refundedInrMinor > 0 ? formatInr(line.refundedInrMinor) : "—"}
                </Text>
                <Text style={styles.colNet}>{formatInr(line.netInrMinor)}</Text>
              </View>
            ))
          )}
        </View>

        <View style={styles.totalsBlock}>
          <View style={styles.totalRow}>
            <Text>Gross</Text>
            <Text>{formatInr(input.totals.grossInrMinor)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text>
              {input.commissionBps === 0
                ? "haat fee — none (haat's margin is added on top of your price)"
                : `haat fee (${ratePct}%, orders sold under earlier terms)`}
            </Text>
            <Text>− {formatInr(input.totals.commissionInrMinor)}</Text>
          </View>
          {input.totals.refundedInrMinor > 0 && (
            <View style={styles.totalRow}>
              <Text>Refunds</Text>
              <Text>− {formatInr(input.totals.refundedInrMinor)}</Text>
            </View>
          )}
          <View style={styles.totalRowFinal}>
            <Text>Net to your account</Text>
            <Text>{formatInr(input.totals.netInrMinor)}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>
            Generated {formatDateIso(new Date())} · All amounts in Indian Rupees · Reconciles to the
            per-order ledger in /seller/payouts.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

export async function generateMonthlyStatement(
  input: MonthlyStatementInput,
): Promise<GeneratedDoc> {
  const stream = await pdf(<StatementDocument input={input} />).toBuffer();
  return {
    filename: monthlyStatementFilename(input.sellerId, input.yearMonth),
    bytes: await streamToBuffer(stream),
  };
}

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}
