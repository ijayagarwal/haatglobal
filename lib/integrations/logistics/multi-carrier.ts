/**
 * MultiCarrierRouter — Plan P4.C038.
 *
 * When LOGISTICS_PROVIDER=multi, the router fans rate-quote requests
 * out to every configured carrier in parallel and picks the cheapest
 * valid result. The choice is logged with the cost comparison so ops
 * can audit "why this carrier, why not that one" later.
 *
 * For lifecycle ops (bookShipment + getLabel + track), the router
 * stores which carrier picked up each shipment in the haat
 * `shipments.carrier` column (added in the schema barrel; existing
 * column from Phase 3 — no migration). When the seller marks-packed
 * + we book, the router resolves carrier from the rate result it
 * returned. For getLabel/track, the carrier name on the shipments
 * row tells us which carrier client to use.
 *
 * Today's call path: only getRate fans out. bookShipment / getLabel /
 * track expect the carrier to be selected upstream + invoked
 * directly on that provider. The router exposes `carrierByName(name)`
 * as the look-up helper.
 */

import { log } from "@/lib/log";
import type {
  BookShipmentInput,
  BookShipmentResult,
  CarrierName,
  LabelResult,
  LogisticsProvider,
  LogisticsRateInput,
  LogisticsRateResult,
  ProviderName,
  TrackResult,
} from "./types";

/**
 * Selection result for the cheapest-valid pick. The caller (book
 * flow) uses `.carrier` to look up the concrete provider for the
 * follow-on `bookShipment`.
 */
export type RouterRateResult = LogisticsRateResult & {
  /** Per-carrier comparison snapshot for the choice log + UI debug. */
  comparison?: Array<{ carrier: ProviderName; amountInrMinor?: number; reason?: string }>;
};

export class MultiCarrierRouter implements LogisticsProvider {
  readonly name: ProviderName = "multi";
  readonly supportedQuoteCurrencies = ["INR"] as const;

  constructor(private readonly providers: LogisticsProvider[]) {
    if (providers.length === 0) {
      throw new Error("MultiCarrierRouter constructed with zero providers.");
    }
  }

  /**
   * Fan rate-quote requests out in parallel. Returns the cheapest
   * valid result. Logs the full comparison so a future ops surface
   * (Bull-Board / status page) can render "why this carrier".
   *
   * Errors from individual providers are absorbed — one bad provider
   * doesn't poison the pool. If every provider misses, return the
   * first miss reason verbatim so the buyer surface degrades the way
   * it would have under a single carrier.
   */
  async getRate(input: LogisticsRateInput): Promise<LogisticsRateResult> {
    const settled = await Promise.allSettled(this.providers.map((p) => p.getRate(input)));

    const comparison: Array<{
      carrier: ProviderName;
      amountInrMinor?: number;
      reason?: string;
    }> = [];
    let cheapest: { provider: LogisticsProvider; result: LogisticsRateResult } | null = null;
    let firstMiss: LogisticsRateResult | null = null;

    settled.forEach((s, i) => {
      const provider = this.providers[i];
      if (!provider) return;
      if (s.status === "rejected") {
        comparison.push({ carrier: provider.name, reason: "threw" });
        return;
      }
      if (!s.value.ok) {
        comparison.push({ carrier: provider.name, reason: s.value.miss.reason });
        if (!firstMiss) firstMiss = s.value;
        return;
      }
      comparison.push({ carrier: provider.name, amountInrMinor: s.value.rate.amountInrMinor });
      if (
        !cheapest ||
        (s.value.ok &&
          s.value.rate.amountInrMinor <
            (cheapest.result.ok ? cheapest.result.rate.amountInrMinor : Infinity))
      ) {
        cheapest = { provider, result: s.value };
      }
    });

    if (!cheapest) {
      log.warn({ comparison, toCountry: input.toCountry }, "multi-carrier router: no valid quote");
      return (
        firstMiss ?? {
          ok: false,
          miss: { reason: "provider_error", message: "All carriers failed to quote." },
        }
      );
    }

    const winner = cheapest as { provider: LogisticsProvider; result: LogisticsRateResult };
    log.info(
      { picked: winner.provider.name, toCountry: input.toCountry, comparison },
      "multi-carrier router: pick",
    );
    return winner.result;
  }

  /** Resolve a concrete provider by name. Used by the book flow when
   *  the seller's marks-packed action runs against the carrier the
   *  router selected at rate-quote time. */
  carrierByName(name: CarrierName): LogisticsProvider | null {
    return this.providers.find((p) => p.name === name) ?? null;
  }

  /**
   * Default to the first provider for shipment ops when the caller
   * doesn't pass a carrier hint. The book flow normally calls
   * `carrierByName(shipment.carrier)` first; this is a safety net.
   */
  async bookShipment(input: BookShipmentInput): Promise<BookShipmentResult> {
    const provider = this.providers[0];
    if (!provider) {
      return { ok: false, reason: "provider_error", message: "No carriers configured." };
    }
    return provider.bookShipment(input);
  }

  async getLabel(providerShipmentId: string): Promise<LabelResult> {
    const provider = this.providers[0];
    if (!provider) {
      return { ok: false, reason: "provider_error", message: "No carriers configured." };
    }
    return provider.getLabel(providerShipmentId);
  }

  async track(awb: string): Promise<TrackResult> {
    const provider = this.providers[0];
    if (!provider) {
      return { ok: false, reason: "provider_error", message: "No carriers configured." };
    }
    return provider.track(awb);
  }
}
