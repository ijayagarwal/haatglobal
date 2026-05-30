/**
 * Duty + destination-VAT provider seam (Build Spec §8.2).
 *
 * One call returns *both* the import duty and the destination-country VAT/GST
 * the buyer would owe on a DDP shipment. We surface them as separate lines
 * in the breakdown so the receipt is honest, but a single provider call
 * keeps us from re-walking the HS-code table twice.
 *
 * Real swap targets: Zonos, EasyShip, Customs.gov direct APIs. The MVP mock
 * encodes the rough current rates for the supported destinations + the most
 * relevant HS chapters in the seeded catalogue (silk apparel 6214, ceramics
 * 6912/6914, spices 0904/0908, oils 1511/1513, jewellery 7113, leather 4202).
 */

export type DutyInput = {
  toCountry: string; // ISO-3166 alpha-2
  hsCode: string | null; // 4–10 digits; the mock keys on the 4-digit prefix
  declaredValueInrMinor: number;
  shippingInrMinor: number;
};

export type DutyQuote = {
  /** Import duty owed to customs, in INR minor units. */
  dutyInrMinor: number;
  /** Destination VAT/GST on (item + shipping + duty), in INR minor units. */
  taxInrMinor: number;
  /** Whether the destination supports DDP at this declared value. */
  ddp: boolean;
  /** Source notes for the receipt — "5% MFN duty on 6214 to US" etc. */
  notes: string[];
};

export interface DutyProvider {
  quote(input: DutyInput): Promise<DutyQuote>;
}
