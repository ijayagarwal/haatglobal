import "server-only";

/**
 * FIRC mock PDF — Plan P4.C074.
 *
 * Foreign Inward Remittance Certificate. In production, this is
 * issued by the seller's AD-Cat-1 bank (or the PA-CB partner once
 * one's chosen — open question §22). The mock generates a
 * brand-styled stub PDF off the payout's source breakdown so
 * sellers have something to attach to their export incentive
 * filings until the real upstream lands.
 *
 * Surfacing it: the seller payouts page (P4.C024) reads
 * `payouts.fircUrl`. This module's `generateFirc` is invoked on
 * the first paid-status flip in the payout cron.
 */

import { Document, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatDateIso, formatInr } from "./format";
import type { FircInput } from "./statement-types";
import type { GeneratedDoc } from "./types";

export function fircFilename(payoutId: string): string {
  return `firc-${payoutId.slice(0, 8)}.pdf`;
}

const styles = StyleSheet.create({
  page: {
    backgroundColor: "#F5F1EA",
    color: "#14110C",
    padding: 48,
    fontSize: 10,
    fontFamily: "Helvetica",
  },
  banner: {
    alignItems: "center",
    marginBottom: 24,
    paddingBottom: 16,
    borderBottomWidth: 2,
    borderBottomColor: "#14110C",
  },
  wordmark: { fontSize: 18, fontFamily: "Times-Roman", letterSpacing: -0.5 },
  title: {
    fontSize: 20,
    fontFamily: "Times-Roman",
    letterSpacing: 2,
    marginTop: 8,
    textTransform: "uppercase",
  },
  subtitle: { fontSize: 10, color: "#6B6358", marginTop: 4 },
  section: { marginBottom: 18 },
  label: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#6B6358",
    marginBottom: 4,
  },
  fact: { fontFamily: "Times-Roman", fontSize: 12 },
  sourcesTable: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#14110C",
  },
  sourceRow: {
    flexDirection: "row",
    paddingVertical: 5,
    borderBottomWidth: 0.5,
    borderBottomColor: "#D1CBC0",
  },
  sourceHeader: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#14110C",
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  colCurrency: { width: "30%" },
  colSourceAmount: { width: "35%", textAlign: "right" },
  colInr: { width: "35%", textAlign: "right" },
  totalsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 8,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: "#14110C",
    fontFamily: "Times-Roman",
    fontSize: 12,
  },
  mockTag: {
    marginTop: 24,
    backgroundColor: "#EBE5DA",
    padding: 10,
    fontSize: 8,
    color: "#6B6358",
  },
});

function FircDocument({ input }: { input: FircInput }) {
  return (
    <Document
      title={`FIRC ${input.payoutId}`}
      author="haat"
      subject="Foreign Inward Remittance Certificate (mock)"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.banner}>
          <Text style={styles.wordmark}>haat</Text>
          <Text style={styles.title}>Foreign Inward Remittance</Text>
          <Text style={styles.subtitle}>
            Provisional certificate · MVP — replace with bank-issued FIRC
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Beneficiary</Text>
          <Text style={styles.fact}>{input.sellerBusinessName}</Text>
          <Text style={{ fontSize: 9, color: "#6B6358", marginTop: 2 }}>
            Seller id: {input.sellerId}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Settlement</Text>
          <Text style={{ fontSize: 11 }}>Payout id: {input.payoutId}</Text>
          <Text style={{ fontSize: 11 }}>UTR: {input.utr}</Text>
          <Text style={{ fontSize: 11 }}>Settled: {formatDateIso(input.settledAt)}</Text>
          {input.bankAccountLast4 && (
            <Text style={{ fontSize: 11 }}>
              Account ending {input.bankAccountLast4}
              {input.ifsc ? ` · IFSC ${input.ifsc}` : ""}
            </Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Foreign currency receipts</Text>
          <View style={styles.sourcesTable}>
            <View style={styles.sourceHeader}>
              <Text style={styles.colCurrency}>Currency</Text>
              <Text style={styles.colSourceAmount}>Buyer paid</Text>
              <Text style={styles.colInr}>Converted (INR)</Text>
            </View>
            {input.sources.map((s) => (
              <View key={s.currency} style={styles.sourceRow}>
                <Text style={styles.colCurrency}>{s.currency}</Text>
                <Text style={styles.colSourceAmount}>{formatInr(s.amountMinor)}</Text>
                <Text style={styles.colInr}>{formatInr(s.inrMinor)}</Text>
              </View>
            ))}
            <View style={styles.totalsRow}>
              <Text>Total credited (INR)</Text>
              <Text>{formatInr(input.amountInrMinor)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.mockTag}>
          <Text>
            This is a provisional certificate generated by the haat platform pending the AD-Cat-1
            bank's official FIRC issuance. Once the bank's certificate arrives, it supersedes this
            document for DGFT / RBI export-incentive filings.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

export async function generateFirc(input: FircInput): Promise<GeneratedDoc> {
  const stream = await pdf(<FircDocument input={input} />).toBuffer();
  return {
    filename: fircFilename(input.payoutId),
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
