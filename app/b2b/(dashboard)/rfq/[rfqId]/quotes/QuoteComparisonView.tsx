"use client";

import { useMemo, useState } from "react";
import type { BuyerQuoteRow } from "@/lib/rfq/buyer-queries";
import {
  bestMatchQuoteId,
  type ComparisonContext,
  certCoverage,
  filterQuotes,
  type QuoteFilters,
  type QuoteSort,
  sortQuotes,
} from "@/lib/rfq/quote-comparison";
import { QuoteDetailSheet } from "./QuoteDetailSheet";

/**
 * QuoteComparisonView — Plan P5.C037-039.
 *
 * Holds the filter chips + sort state. Drives the rendered cohort
 * by piping `quotes` through the pure filter + sort helpers. The
 * AI's top pick (highest aiRankScore among submitted) gets the
 * indigo "Best match" ribbon — independent of the sort the buyer
 * chose, so even after sorting by price the ribbon still flags
 * the AI pick.
 */
export function QuoteComparisonView({
  quotes,
  ctx,
  rfqId,
}: {
  quotes: BuyerQuoteRow[];
  ctx: ComparisonContext;
  rfqId: string;
}) {
  const [filters, setFilters] = useState<QuoteFilters>({});
  const [sort, setSort] = useState<QuoteSort>("best-match");
  const [openQuoteId, setOpenQuoteId] = useState<string | null>(null);

  const best = useMemo(() => bestMatchQuoteId(quotes), [quotes]);

  const rendered = useMemo(
    () => sortQuotes(filterQuotes(quotes, filters, ctx), sort),
    [quotes, filters, ctx, sort],
  );

  const openQuote = openQuoteId ? (quotes.find((q) => q.quoteId === openQuoteId) ?? null) : null;

  const toggle = (key: keyof QuoteFilters) =>
    setFilters((prev) => ({ ...prev, [key]: !prev[key] }));

  if (quotes.length === 0) {
    return (
      <div className="border-mist bg-paper rounded-card border p-10 text-center">
        <p className="font-serif text-h3 text-ink mb-2">Quotes are still arriving.</p>
        <p className="text-body text-stone max-w-md mx-auto">
          Most trade-tier sellers respond within 24 hours of being matched. Check back tomorrow.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3 md:justify-between">
        <div className="flex flex-wrap gap-2">
          <Chip
            active={!filters.hasSamples && !filters.meetsAllCerts && !filters.withinTargetPrice}
            onClick={() => setFilters({})}
            label="All"
          />
          <Chip
            active={filters.hasSamples === true}
            onClick={() => toggle("hasSamples")}
            label="Has samples"
          />
          <Chip
            active={filters.meetsAllCerts === true}
            onClick={() => toggle("meetsAllCerts")}
            label={`Meets all certs${
              ctx.requiredCertifications.length > 0 ? ` (${ctx.requiredCertifications.length})` : ""
            }`}
            disabled={ctx.requiredCertifications.length === 0}
          />
          <Chip
            active={filters.withinTargetPrice === true}
            onClick={() => toggle("withinTargetPrice")}
            label="Within target price"
            disabled={ctx.targetUnitPriceUsdMinor == null}
          />
        </div>

        <label className="text-body-sm text-stone flex items-center gap-2">
          Sort by
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as QuoteSort)}
            className="border-mist bg-paper text-body-sm rounded-card border px-2 py-1 outline-none focus:border-ink"
          >
            <option value="best-match">Best match</option>
            <option value="lowest-price">Lowest price</option>
            <option value="fastest-delivery">Fastest delivery</option>
          </select>
        </label>
      </div>

      {rendered.length === 0 ? (
        <div className="border-mist bg-paper rounded-card border p-8 text-center">
          <p className="text-body text-stone">
            No quotes match those filters. Loosen one to see more.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {rendered.map((q) => (
            <li key={q.quoteId}>
              <QuoteCard
                quote={q}
                ctx={ctx}
                isBestMatch={q.quoteId === best}
                onView={() => setOpenQuoteId(q.quoteId)}
              />
            </li>
          ))}
        </ul>
      )}

      <QuoteDetailSheet
        open={openQuoteId != null}
        onOpenChange={(next) => {
          if (!next) setOpenQuoteId(null);
        }}
        quote={openQuote}
        rfqId={rfqId}
        ctx={ctx}
      />
    </div>
  );
}

function Chip({
  active,
  onClick,
  label,
  disabled = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`text-body-sm rounded-full border px-3 py-1.5 transition-colors ${
        active ? "bg-ink text-paper border-ink" : "border-mist text-ink bg-paper hover:border-ink"
      } ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
    >
      {label}
    </button>
  );
}

function QuoteCard({
  quote: q,
  ctx,
  isBestMatch,
  onView,
}: {
  quote: BuyerQuoteRow;
  ctx: ComparisonContext;
  isBestMatch: boolean;
  onView: () => void;
}) {
  const coverage = certCoverage(q, ctx);
  const tierLabel =
    q.sellerTier === "trade" ? "Trade" : q.sellerTier === "verified" ? "haat verified" : "New";
  const location = [q.sellerCity, q.sellerState].filter(Boolean).join(", ");

  return (
    <article className="border-mist bg-paper relative flex h-full flex-col rounded-card border p-5">
      {isBestMatch && (
        <span className="bg-indigo text-paper text-caption absolute -top-2 right-4 rounded-full px-3 py-0.5 font-medium uppercase tracking-[1px]">
          Best match
        </span>
      )}

      <header className="border-mist border-b pb-3">
        <p className="font-serif text-h4 text-ink leading-snug">
          {q.sellerBusinessName ?? "Unnamed seller"}
        </p>
        <p className="text-caption text-stone mt-1 flex items-center gap-2">
          <TierBadge tier={q.sellerTier} label={tierLabel} />
          {location && <span>· {location}</span>}
        </p>
        {q.sellerTotalOrders > 0 && (
          <p className="text-caption text-stone mt-1">
            {q.sellerTotalOrders.toLocaleString("en-US")} orders fulfilled
            {q.sellerAvgRating != null && ` · ${q.sellerAvgRating.toFixed(1)}★`}
          </p>
        )}
      </header>

      <dl className="mt-3 grid grid-cols-2 gap-y-2 gap-x-3 text-body-sm">
        <Row
          label="Unit price"
          value={q.unitPriceUsdMinor != null ? `$${(q.unitPriceUsdMinor / 100).toFixed(2)}` : "—"}
        />
        <Row label="MOQ" value={q.moq != null ? q.moq.toLocaleString("en-US") : "—"} />
        <Row label="Lead time" value={q.leadTimeDays != null ? `${q.leadTimeDays} days` : "—"} />
        <Row label="Validity" value={q.validityDays != null ? `${q.validityDays} days` : "—"} />
      </dl>

      {q.paymentTerms.length > 0 && (
        <div className="mt-3">
          <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">Accepts</p>
          <p className="text-body-sm text-ink">{q.paymentTerms.join(" · ")}</p>
        </div>
      )}

      {ctx.requiredCertifications.length > 0 && (
        <div className="mt-3">
          <p className="text-label text-stone mb-1 uppercase tracking-[1.5px]">Certifications</p>
          <p className={`text-body-sm ${coverage.coversAll ? "text-sage" : "text-ink/80"}`}>
            {coverage.coversAll ? "✓ " : ""}
            {coverage.held} of {coverage.required} required
          </p>
        </div>
      )}

      {q.notes && (
        <details className="border-mist mt-4 border-t pt-3">
          <summary className="text-caption text-stone hover:text-ink cursor-pointer">
            Seller's notes
          </summary>
          <p className="text-body-sm text-ink/90 mt-2 whitespace-pre-line leading-relaxed">
            {q.notes}
          </p>
        </details>
      )}

      <footer className="mt-auto flex flex-wrap gap-2 pt-4">
        <button
          type="button"
          onClick={onView}
          className="bg-ink text-paper text-body-sm hover:bg-ink/90 flex-1 rounded-card px-3 py-2 font-medium transition-colors"
        >
          View full quote
        </button>
      </footer>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-label text-stone uppercase tracking-[1.5px]">{label}</dt>
      <dd className="text-body-sm text-ink mt-0.5 font-medium">{value}</dd>
    </div>
  );
}

function TierBadge({ tier, label }: { tier: "new" | "verified" | "trade"; label: string }) {
  if (tier === "trade") {
    return (
      <span className="bg-indigo text-paper text-caption rounded-full px-2 py-0.5">{label}</span>
    );
  }
  if (tier === "verified") {
    return (
      <span className="border-sage text-sage text-caption rounded-full border px-2 py-0.5">
        {label}
      </span>
    );
  }
  return <span className="text-caption text-stone">{label}</span>;
}
