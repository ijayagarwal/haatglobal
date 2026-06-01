import "server-only";

/**
 * Commercial invoice PDF — Plan P4.C051.
 *
 * The customs-mandatory doc for cross-border shipments. Carriers
 * (DHL, FedEx) and destination customs ask for this in clear:
 *   • Seller (shipper) name + address + tax id (GST / IEC)
 *   • Buyer (consignee) name + address
 *   • Per-line: description, HS code, quantity, unit price, total
 *   • Order number + invoice date
 *   • Currency: INR (haat seller-side ledger is always INR)
 *
 * Brand: monochrome ink-on-bone, Fraunces serif title, Inter body —
 * matches the haat editorial restraint. The PDF is intentionally
 * austere: customs officers read these on photocopies, decoration is
 * noise.
 */

import { Document, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import {
  commercialInvoiceFilename,
  formatDateIso,
  formatInr,
  lineSubtotalInrMinor,
  totalLineQty,
} from "./format";
import type { CustomsDocInput, GeneratedDoc } from "./types";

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
  title: {
    fontSize: 18,
    fontFamily: "Times-Roman",
    fontWeight: "normal",
    letterSpacing: 1,
  },
  wordmark: {
    fontSize: 14,
    fontFamily: "Times-Roman",
    letterSpacing: -0.5,
  },
  meta: {
    textAlign: "right",
    fontSize: 9,
  },
  parties: {
    flexDirection: "row",
    marginBottom: 18,
    gap: 18,
  },
  partyBlock: {
    flex: 1,
  },
  label: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#6B6358",
    marginBottom: 4,
  },
  table: {
    marginTop: 6,
    marginBottom: 18,
    borderTopWidth: 1,
    borderTopColor: "#14110C",
  },
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6,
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
  colDescription: { width: "44%" },
  colHs: { width: "14%" },
  colQty: { width: "10%", textAlign: "right" },
  colUnit: { width: "16%", textAlign: "right" },
  colTotal: { width: "16%", textAlign: "right" },
  totalsBlock: {
    alignSelf: "flex-end",
    width: "40%",
    marginTop: 6,
  },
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
    fontSize: 11,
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

function CommercialInvoiceDocument({ input }: { input: CustomsDocInput }) {
  return (
    <Document
      title={`Commercial Invoice ${input.orderNumber}`}
      author="haat"
      subject="Commercial Invoice"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.wordmark}>haat</Text>
            <Text style={{ marginTop: 8, fontSize: 8, color: "#6B6358" }}>
              Made in India, shipped to the world.
            </Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.title}>Commercial Invoice</Text>
            <Text style={{ marginTop: 6 }}>Order: {input.orderNumber}</Text>
            <Text>Date: {formatDateIso(input.placedAt)}</Text>
            <Text>Currency: INR</Text>
          </View>
        </View>

        <View style={styles.parties}>
          <View style={styles.partyBlock}>
            <Text style={styles.label}>Shipper</Text>
            <Text style={{ fontFamily: "Times-Roman", fontSize: 11 }}>
              {input.shipFrom.businessName}
            </Text>
            <Text>
              {input.shipFrom.city}, {input.shipFrom.state} {input.shipFrom.pincode}
            </Text>
            <Text>{input.shipFrom.country}</Text>
            {input.shipFrom.gstNumber && (
              <Text style={{ marginTop: 4 }}>GST: {input.shipFrom.gstNumber}</Text>
            )}
            {input.shipFrom.iecCode && <Text>IEC: {input.shipFrom.iecCode}</Text>}
          </View>
          <View style={styles.partyBlock}>
            <Text style={styles.label}>Consignee</Text>
            <Text style={{ fontFamily: "Times-Roman", fontSize: 11 }}>{input.shipTo.fullName}</Text>
            <Text>{input.shipTo.line1}</Text>
            {input.shipTo.line2 && <Text>{input.shipTo.line2}</Text>}
            <Text>
              {input.shipTo.city}, {input.shipTo.region} {input.shipTo.postalCode}
            </Text>
            <Text>{input.shipTo.country}</Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colDescription}>Description</Text>
            <Text style={styles.colHs}>HS Code</Text>
            <Text style={styles.colQty}>Qty</Text>
            <Text style={styles.colUnit}>Unit (INR)</Text>
            <Text style={styles.colTotal}>Line (INR)</Text>
          </View>
          {input.lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: PDFs render once; lines never reorder.
            <View key={`${line.hsCode}-${i}`} style={styles.tableRow}>
              <Text style={styles.colDescription}>{line.titleSnapshot}</Text>
              <Text style={styles.colHs}>{line.hsCode}</Text>
              <Text style={styles.colQty}>{line.qty}</Text>
              <Text style={styles.colUnit}>{formatInr(line.unitPriceInrMinor)}</Text>
              <Text style={styles.colTotal}>{formatInr(lineSubtotalInrMinor(line))}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totalsBlock}>
          <View style={styles.totalRow}>
            <Text>Subtotal</Text>
            <Text>{formatInr(input.totals.subtotalInrMinor)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text>Shipping</Text>
            <Text>{formatInr(input.totals.shippingInrMinor)}</Text>
          </View>
          <View style={styles.totalRowFinal}>
            <Text>Total (INR)</Text>
            <Text>{formatInr(input.totals.totalInrMinor)}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>
            Declaration: the contents of this shipment are accurately described and properly
            classified. Country of origin: India. Total items: {totalLineQty(input)}.
          </Text>
        </View>
      </Page>
    </Document>
  );
}

export async function generateCommercialInvoice(input: CustomsDocInput): Promise<GeneratedDoc> {
  const blob = await pdf(<CommercialInvoiceDocument input={input} />).toBuffer();
  return {
    filename: commercialInvoiceFilename(input.orderNumber),
    bytes: await streamToBuffer(blob),
  };
}

/**
 * @react-pdf/renderer's `toBuffer()` returns a NodeJS.ReadableStream
 * (not a Node Buffer). This collapses it to a single Buffer so the
 * Supabase upload helper can use it directly.
 */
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
