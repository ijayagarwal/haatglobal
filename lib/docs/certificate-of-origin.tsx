import "server-only";

/**
 * Certificate of Origin PDF — Plan P4.C052.
 *
 * Customs in destination countries (especially in the EU + GCC)
 * require this for non-preferential origin verification. India-origin
 * goods get preferential treatment under various trade agreements
 * (ITTA, APTA, ISFTA) when this cert accompanies the shipment.
 *
 * This is a generic, non-preferential CoO suitable for most lanes;
 * preferential certs (Form A, EUR.1) require chamber-of-commerce
 * endorsement and are out of scope for MVP.
 */

import { Document, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { certificateOfOriginFilename, formatDateIso, totalLineQty } from "./format";
import type { CustomsDocInput, GeneratedDoc } from "./types";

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
  wordmark: {
    fontSize: 18,
    fontFamily: "Times-Roman",
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 22,
    fontFamily: "Times-Roman",
    letterSpacing: 2,
    marginTop: 8,
    textTransform: "uppercase",
  },
  subtitle: {
    fontSize: 10,
    color: "#6B6358",
    marginTop: 4,
  },
  section: { marginBottom: 18 },
  label: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#6B6358",
    marginBottom: 4,
  },
  fact: { fontFamily: "Times-Roman", fontSize: 12 },
  paragraph: {
    marginTop: 10,
    lineHeight: 1.5,
    fontSize: 10,
  },
  goodsTable: {
    marginTop: 12,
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
  colDesc: { width: "60%" },
  colHs: { width: "20%" },
  colQty: { width: "20%", textAlign: "right" },
  signatureBlock: {
    marginTop: 48,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  signatureCell: {
    width: "45%",
  },
  signatureLine: {
    marginTop: 28,
    borderTopWidth: 0.5,
    borderTopColor: "#14110C",
    paddingTop: 4,
    fontSize: 9,
    color: "#6B6358",
  },
});

function CertificateOfOriginDocument({ input }: { input: CustomsDocInput }) {
  return (
    <Document
      title={`Certificate of Origin ${input.orderNumber}`}
      author="haat"
      subject="Non-preferential Certificate of Origin"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.banner}>
          <Text style={styles.wordmark}>haat</Text>
          <Text style={styles.title}>Certificate of Origin</Text>
          <Text style={styles.subtitle}>Non-preferential · India-origin goods</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Reference</Text>
          <Text style={styles.fact}>Order {input.orderNumber}</Text>
          <Text style={{ fontSize: 9, color: "#6B6358", marginTop: 2 }}>
            Issued {formatDateIso(input.placedAt)}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Exporter</Text>
          <Text style={styles.fact}>{input.shipFrom.businessName}</Text>
          <Text>
            {input.shipFrom.city}, {input.shipFrom.state} {input.shipFrom.pincode}, India
          </Text>
          {input.shipFrom.iecCode && (
            <Text style={{ marginTop: 2 }}>IEC: {input.shipFrom.iecCode}</Text>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Consignee</Text>
          <Text style={styles.fact}>{input.shipTo.fullName}</Text>
          <Text>
            {input.shipTo.line1}
            {input.shipTo.line2 ? `, ${input.shipTo.line2}` : ""}, {input.shipTo.city},{" "}
            {input.shipTo.region} {input.shipTo.postalCode}, {input.shipTo.country}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Goods declared</Text>
          <View style={styles.goodsTable}>
            <View style={styles.tableHeader}>
              <Text style={styles.colDesc}>Description</Text>
              <Text style={styles.colHs}>HS Code</Text>
              <Text style={styles.colQty}>Qty</Text>
            </View>
            {input.lines.map((line, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: PDFs render once; lines never reorder.
              <View key={`${line.hsCode}-${i}`} style={styles.tableRow}>
                <Text style={styles.colDesc}>{line.titleSnapshot}</Text>
                <Text style={styles.colHs}>{line.hsCode}</Text>
                <Text style={styles.colQty}>{line.qty}</Text>
              </View>
            ))}
          </View>
          <Text style={{ marginTop: 6, fontSize: 9, color: "#6B6358" }}>
            Total items: {totalLineQty(input)}
          </Text>
        </View>

        <Text style={styles.paragraph}>
          We, the exporter named above, hereby certify that the goods described in this document
          were wholly produced or have undergone substantial transformation in the Republic of
          India, and qualify as goods of Indian origin for non-preferential purposes.
        </Text>
        <Text style={styles.paragraph}>
          Carrier: {input.shipment.carrier}
          {input.shipment.awb ? ` · AWB ${input.shipment.awb}` : ""}.
        </Text>

        <View style={styles.signatureBlock}>
          <View style={styles.signatureCell}>
            <Text style={styles.signatureLine}>
              Exporter signature · {input.shipFrom.businessName}
            </Text>
          </View>
          <View style={styles.signatureCell}>
            <Text style={styles.signatureLine}>haat marketplace · platform endorsement</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export async function generateCertificateOfOrigin(input: CustomsDocInput): Promise<GeneratedDoc> {
  const stream = await pdf(<CertificateOfOriginDocument input={input} />).toBuffer();
  return {
    filename: certificateOfOriginFilename(input.orderNumber),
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
