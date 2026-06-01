import "server-only";

/**
 * Packing list PDF — Plan P4.C052.
 *
 * Customs + carrier docs require a packing list alongside the
 * commercial invoice: same line items, but the focus is *physical*
 * (weight per line, total weight, AWB / tracking number) rather than
 * monetary. Customs uses this to verify what's physically in the
 * box matches the invoice declaration.
 *
 * Identical visual language to the commercial invoice so a carrier
 * stapling the two together gets a cohesive packet.
 */

import { Document, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatDateIso, formatWeightG, packingListFilename, totalLineQty } from "./format";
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
    letterSpacing: 1,
  },
  wordmark: {
    fontSize: 14,
    fontFamily: "Times-Roman",
    letterSpacing: -0.5,
  },
  meta: { textAlign: "right", fontSize: 9 },
  label: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#6B6358",
    marginBottom: 4,
  },
  parties: {
    flexDirection: "row",
    marginBottom: 18,
    gap: 18,
  },
  partyBlock: { flex: 1 },
  table: {
    marginTop: 6,
    marginBottom: 18,
    borderTopWidth: 1,
    borderTopColor: "#14110C",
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
  tableRow: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: 0.5,
    borderBottomColor: "#D1CBC0",
  },
  colDescription: { width: "50%" },
  colHs: { width: "16%" },
  colQty: { width: "14%", textAlign: "right" },
  colWeight: { width: "20%", textAlign: "right" },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 8,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: "#14110C",
    fontFamily: "Times-Roman",
    fontSize: 11,
  },
  shipmentBlock: {
    marginTop: 18,
    padding: 12,
    backgroundColor: "#EBE5DA",
    borderRadius: 2,
  },
});

function PackingListDocument({ input }: { input: CustomsDocInput }) {
  return (
    <Document title={`Packing List ${input.orderNumber}`} author="haat" subject="Packing List">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.wordmark}>haat</Text>
            <Text style={{ marginTop: 8, fontSize: 8, color: "#6B6358" }}>
              Made in India, shipped to the world.
            </Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.title}>Packing List</Text>
            <Text style={{ marginTop: 6 }}>Order: {input.orderNumber}</Text>
            <Text>Date: {formatDateIso(input.placedAt)}</Text>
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
            <Text style={styles.colWeight}>Net wt / unit</Text>
          </View>
          {input.lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: PDFs render once; lines never reorder.
            <View key={`${line.hsCode}-${i}`} style={styles.tableRow}>
              <Text style={styles.colDescription}>{line.titleSnapshot}</Text>
              <Text style={styles.colHs}>{line.hsCode}</Text>
              <Text style={styles.colQty}>{line.qty}</Text>
              <Text style={styles.colWeight}>{formatWeightG(line.weightG)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.summary}>
          <Text>Total items: {totalLineQty(input)}</Text>
          <Text>Total weight: {formatWeightG(input.shipment.totalWeightG)}</Text>
        </View>

        <View style={styles.shipmentBlock}>
          <Text style={styles.label}>Shipment</Text>
          <Text>Carrier: {input.shipment.carrier}</Text>
          {input.shipment.awb && <Text>Tracking / AWB: {input.shipment.awb}</Text>}
          <Text>Origin: India · Destination: {input.shipTo.country}</Text>
        </View>
      </Page>
    </Document>
  );
}

export async function generatePackingList(input: CustomsDocInput): Promise<GeneratedDoc> {
  const stream = await pdf(<PackingListDocument input={input} />).toBuffer();
  return {
    filename: packingListFilename(input.orderNumber),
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
