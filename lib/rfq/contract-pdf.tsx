import "server-only";

/**
 * RFQ contract PDF — Plan P5.C042.
 *
 * Generated when a buyer accepts a quote. Mirrors the customs-invoice
 * pattern (lib/docs/commercial-invoice.tsx) — bone canvas, ink type,
 * editorial restraint. Customs officers see invoices on photocopies,
 * but contracts get read by procurement managers in PDF readers; the
 * brand vocabulary applies either way.
 *
 * The doc is a self-contained legal record:
 *   • Both parties (buyer's business + seller)
 *   • Snapshotted deal terms (price, qty, lead time, payment terms)
 *   • Typed e-signature from the buyer (DocuSign-lite per spec §9.3)
 *   • Seller signature line — filled when the seller opens the
 *     contract from their dashboard (P5.C051+)
 *
 * Returned as bytes; the caller uploads to Supabase Storage.
 */

import { Document, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { buildContractClauses } from "./contract-clauses";

const PALETTE = {
  bone: "#F5F1EA",
  ink: "#14110C",
  stone: "#6B6358",
  mist: "#D1CBC0",
};

const styles = StyleSheet.create({
  page: {
    backgroundColor: PALETTE.bone,
    color: PALETTE.ink,
    padding: 36,
    fontSize: 10,
    fontFamily: "Helvetica",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 24,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: PALETTE.ink,
  },
  title: {
    fontSize: 22,
    fontFamily: "Times-Roman",
    letterSpacing: 1,
  },
  wordmark: {
    fontSize: 16,
    fontFamily: "Times-Roman",
    letterSpacing: -0.5,
  },
  meta: {
    textAlign: "right",
    fontSize: 9,
  },
  label: {
    fontSize: 8,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: PALETTE.stone,
    marginBottom: 4,
  },
  parties: {
    flexDirection: "row",
    marginBottom: 22,
    gap: 18,
  },
  partyBlock: {
    flex: 1,
    padding: 12,
    borderWidth: 0.5,
    borderColor: PALETTE.mist,
  },
  partyName: {
    fontSize: 12,
    fontFamily: "Times-Roman",
    marginBottom: 4,
  },
  termsTable: {
    marginBottom: 24,
    borderTopWidth: 1,
    borderTopColor: PALETTE.ink,
  },
  termRow: {
    flexDirection: "row",
    paddingVertical: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: PALETTE.mist,
  },
  termLabel: {
    width: "40%",
    fontSize: 9,
    color: PALETTE.stone,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  termValue: {
    flex: 1,
    fontSize: 11,
  },
  clause: {
    marginTop: 16,
    fontSize: 9,
    lineHeight: 1.5,
    color: PALETTE.ink,
  },
  clauseTitle: {
    fontSize: 10,
    fontFamily: "Times-Roman",
    marginBottom: 4,
  },
  signatures: {
    flexDirection: "row",
    gap: 18,
    marginTop: 32,
  },
  signatureBlock: {
    flex: 1,
    borderTopWidth: 0.5,
    borderTopColor: PALETTE.ink,
    paddingTop: 6,
  },
  signatureName: {
    fontSize: 12,
    fontFamily: "Times-Italic",
    marginBottom: 4,
  },
  signatureMeta: {
    fontSize: 8,
    color: PALETTE.stone,
  },
  footer: {
    position: "absolute",
    bottom: 24,
    left: 36,
    right: 36,
    fontSize: 7,
    color: PALETTE.stone,
    textAlign: "center",
    letterSpacing: 0.4,
  },
});

export type ContractInput = {
  rfqId: string;
  contractDate: Date;

  /** Buyer side. */
  buyerBusinessName: string;
  buyerCountry: string;
  buyerSignatureName: string;
  buyerSignatureAt: Date;

  /** Seller side — signature filled later. */
  sellerBusinessName: string;
  sellerCity: string | null;
  sellerState: string | null;

  /** Deal terms — snapshotted at accept-time. */
  categoryLabel: string;
  specs: string;
  quantity: number;
  unitPriceUsdMinor: number;
  totalUsdMinor: number;
  leadTimeDays: number;
  paymentTerms: string[];
  destinationCountry: string;
};

function formatUsd(minor: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
}

function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(d);
}

export function ContractDoc(input: ContractInput) {
  const location = [input.sellerCity, input.sellerState].filter(Boolean).join(", ");

  return (
    <Document
      title={`haat contract — RFQ ${input.rfqId.slice(0, 8)}`}
      author="haat"
      subject="haat trade RFQ contract"
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.wordmark}>haat</Text>
            <Text style={{ fontSize: 9, color: PALETTE.stone, marginTop: 2 }}>
              India's marketplace, to the world.
            </Text>
          </View>
          <View style={styles.meta}>
            <Text style={styles.label}>Contract</Text>
            <Text style={{ fontSize: 11, fontFamily: "Times-Roman" }}>
              RFQ {input.rfqId.slice(0, 8).toUpperCase()}
            </Text>
            <Text style={{ marginTop: 4 }}>Dated {formatDate(input.contractDate)}</Text>
          </View>
        </View>

        <View style={styles.parties}>
          <View style={styles.partyBlock}>
            <Text style={styles.label}>Buyer</Text>
            <Text style={styles.partyName}>{input.buyerBusinessName}</Text>
            <Text>{input.buyerCountry}</Text>
          </View>
          <View style={styles.partyBlock}>
            <Text style={styles.label}>Seller</Text>
            <Text style={styles.partyName}>{input.sellerBusinessName}</Text>
            {location ? <Text>{location}, India</Text> : <Text>India</Text>}
          </View>
        </View>

        <Text style={[styles.label, { marginBottom: 8 }]}>Deal terms</Text>
        <View style={styles.termsTable}>
          <Row label="Category" value={input.categoryLabel} />
          <Row label="Specifications" value={input.specs} />
          <Row label="Quantity" value={`${input.quantity.toLocaleString("en-US")} units`} />
          <Row label="Unit price (USD)" value={formatUsd(input.unitPriceUsdMinor)} />
          <Row label="Total (USD)" value={formatUsd(input.totalUsdMinor)} />
          <Row label="Lead time" value={`${input.leadTimeDays} days`} />
          <Row
            label="Payment terms"
            value={input.paymentTerms.length > 0 ? input.paymentTerms.join(" or ") : "As agreed"}
          />
          <Row label="Ships to" value={input.destinationCountry} />
        </View>

        {buildContractClauses({
          paymentTerms: input.paymentTerms,
          totalUsdMinor: input.totalUsdMinor,
          leadTimeDays: input.leadTimeDays,
        }).map((block) => (
          <View key={block.title} style={{ marginBottom: 12 }}>
            <Text style={styles.clauseTitle}>{block.title}</Text>
            <Text style={styles.clause}>{block.body}</Text>
          </View>
        ))}

        <View>
          <Text style={styles.clauseTitle}>Custody + escrow</Text>
          <Text style={styles.clause}>
            All payments transit haat's escrow per the haat Trade Terms. Funds release on confirmed
            delivery + the 7-day window. Disputes follow the haat resolution process.
          </Text>
        </View>

        <View style={{ marginTop: 12 }}>
          <Text style={styles.clauseTitle}>Quality + recourse</Text>
          <Text style={styles.clause}>
            Goods materially conform to the specifications above. Damaged or non-conforming
            shipments are eligible for partial refund, replacement, or full return per haat's Smart
            Returns policy.
          </Text>
        </View>

        <View style={styles.signatures}>
          <View style={styles.signatureBlock}>
            <Text style={styles.label}>Buyer e-signature</Text>
            <Text style={styles.signatureName}>{input.buyerSignatureName}</Text>
            <Text style={styles.signatureMeta}>
              Signed {formatDate(input.buyerSignatureAt)} via haat trade
            </Text>
          </View>
          <View style={styles.signatureBlock}>
            <Text style={styles.label}>Seller e-signature</Text>
            <Text style={[styles.signatureName, { color: PALETTE.stone }]}>(pending)</Text>
            <Text style={styles.signatureMeta}>Awaiting seller acknowledgement on dashboard.</Text>
          </View>
        </View>

        <Text style={styles.footer}>
          Generated by haat · This document is the authoritative record of the deal between the
          parties above.
        </Text>
      </Page>
    </Document>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.termRow}>
      <Text style={styles.termLabel}>{label}</Text>
      <Text style={styles.termValue}>{value}</Text>
    </View>
  );
}

export async function renderContractPdf(input: ContractInput): Promise<Uint8Array> {
  const stream = await pdf(<ContractDoc {...input} />).toBuffer();
  const buffer = await streamToBuffer(stream);
  return new Uint8Array(buffer);
}

/**
 * @react-pdf/renderer's `toBuffer()` returns a NodeJS.ReadableStream
 * (not a Node Buffer). Collapse it to a single Buffer here so the
 * caller can hand it to the Supabase Storage uploader.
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
