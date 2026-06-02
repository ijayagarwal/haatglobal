"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/Sheet";
import type { BuyerQuoteRow } from "@/lib/rfq/buyer-queries";
import { RFQ_PAYMENT_TERMS } from "@/lib/rfq/constants";
import { acceptQuote, counterQuote, type QuoteActionState } from "@/lib/rfq/quote-actions";
import type { ComparisonContext } from "@/lib/rfq/quote-comparison";
import { certCoverage } from "@/lib/rfq/quote-comparison";

/**
 * QuoteDetailSheet — Plan P5.C041-044.
 *
 * Right slide-over with the full quote: attachments, expanded
 * notes, accept form (typed signature), counter form (one round),
 * sample-order link.
 *
 * The Sheet is controlled by the parent — `open` + `onOpenChange`
 * — so the parent comparison view can sequence which quote is
 * being viewed.
 */
export function QuoteDetailSheet({
  open,
  onOpenChange,
  quote,
  rfqId,
  ctx,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  quote: BuyerQuoteRow | null;
  rfqId: string;
  ctx: ComparisonContext;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="end" className="sm:max-w-xl">
        {quote && (
          <>
            <SheetHeader>
              <SheetTitle>{quote.sellerBusinessName ?? "Quote detail"}</SheetTitle>
            </SheetHeader>
            <SheetBody>
              <QuoteDetailBody
                quote={quote}
                rfqId={rfqId}
                ctx={ctx}
                onClose={() => onOpenChange(false)}
              />
            </SheetBody>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function QuoteDetailBody({
  quote,
  rfqId,
  ctx,
  onClose,
}: {
  quote: BuyerQuoteRow;
  rfqId: string;
  ctx: ComparisonContext;
  onClose: () => void;
}) {
  const coverage = certCoverage(quote, ctx);
  const tierLabel =
    quote.sellerTier === "trade"
      ? "Trade"
      : quote.sellerTier === "verified"
        ? "haat verified"
        : "New";

  const [showCounter, setShowCounter] = useState(false);
  const [showAccept, setShowAccept] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <section>
        <p className="text-caption text-stone">
          {tierLabel}
          {(quote.sellerCity || quote.sellerState) &&
            ` · ${[quote.sellerCity, quote.sellerState].filter(Boolean).join(", ")}`}
        </p>
        {quote.sellerTotalOrders > 0 && (
          <p className="text-caption text-stone mt-1">
            {quote.sellerTotalOrders.toLocaleString("en-US")} orders fulfilled
            {quote.sellerAvgRating != null && ` · ${quote.sellerAvgRating.toFixed(1)}★ avg`}
          </p>
        )}
      </section>

      <section>
        <h3 className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Deal terms</h3>
        <dl className="grid grid-cols-2 gap-y-3 text-body-sm">
          <Row
            label="Unit price"
            value={
              quote.unitPriceUsdMinor != null
                ? `$${(quote.unitPriceUsdMinor / 100).toFixed(2)}`
                : "—"
            }
          />
          <Row label="MOQ" value={quote.moq != null ? quote.moq.toLocaleString("en-US") : "—"} />
          <Row
            label="Lead time"
            value={quote.leadTimeDays != null ? `${quote.leadTimeDays} days` : "—"}
          />
          <Row
            label="Validity"
            value={quote.validityDays != null ? `${quote.validityDays} days` : "—"}
          />
        </dl>
        {quote.paymentTerms.length > 0 && (
          <p className="text-body-sm text-ink mt-3">
            <span className="text-stone">Accepts:</span> {quote.paymentTerms.join(" · ")}
          </p>
        )}
      </section>

      {ctx.requiredCertifications.length > 0 && (
        <section>
          <h3 className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Certifications</h3>
          <p className={`text-body-sm ${coverage.coversAll ? "text-sage" : "text-ink/80"}`}>
            {coverage.coversAll
              ? "✓ All required held"
              : `${coverage.held} of ${coverage.required} required held`}
          </p>
          <ul className="mt-2 flex flex-col gap-1">
            {ctx.requiredCertifications.map((cert) => {
              const held = quote.certificationsHeld.includes(cert);
              return (
                <li key={cert} className="text-body-sm flex items-center gap-2">
                  <span className={held ? "text-sage" : "text-stone"}>{held ? "✓" : "○"}</span>
                  <span className={held ? "text-ink" : "text-stone"}>{cert}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {quote.notes && (
        <section>
          <h3 className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Seller notes</h3>
          <p className="text-body-sm text-ink whitespace-pre-line leading-relaxed">{quote.notes}</p>
        </section>
      )}

      {quote.attachmentUrls.length > 0 && (
        <section>
          <h3 className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Attachments</h3>
          <ul className="flex flex-col gap-1">
            {quote.attachmentUrls.map((url) => (
              <li key={url}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-body-sm text-indigo underline-offset-2 hover:underline break-all"
                >
                  {url}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {quote.status === "accepted" ? (
        <section className="border-sage bg-sage/10 rounded-card border p-4">
          <p className="text-body-sm text-sage font-medium">Accepted</p>
          <p className="text-body-sm text-ink mt-1">
            Open the contract for the signed deal terms + PDF.
          </p>
          <Link
            href={`/b2b/rfq/${rfqId}/contract`}
            className="text-body-sm text-ink mt-3 inline-block underline-offset-4 hover:underline"
          >
            View contract →
          </Link>
        </section>
      ) : quote.status === "declined" ||
        quote.status === "withdrawn" ||
        quote.status === "expired" ? (
        <section className="border-mist bg-bone rounded-card border p-4">
          <p className="text-body-sm text-stone">
            This quote is {quote.status} — no further actions.
          </p>
        </section>
      ) : (
        <section className="border-mist border-t pt-5">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAccept(true);
                setShowCounter(false);
              }}
              className="bg-ink text-paper text-body-sm hover:bg-ink/90 flex-1 rounded-card px-3 py-2 font-medium transition-colors"
            >
              Accept quote
            </button>
            {quote.status === "submitted" && (
              <button
                type="button"
                onClick={() => {
                  setShowCounter(true);
                  setShowAccept(false);
                }}
                className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper rounded-card border px-3 py-2 font-medium transition-colors"
              >
                Counter
              </button>
            )}
            <Link
              href="/b2b/sample/coming-soon"
              className="border-mist text-ink text-body-sm hover:border-ink rounded-card border px-3 py-2 font-medium"
            >
              $1 sample
            </Link>
          </div>

          {showAccept && (
            <AcceptQuoteForm
              rfqId={rfqId}
              quoteId={quote.quoteId}
              onCancel={() => setShowAccept(false)}
              onAccepted={onClose}
            />
          )}

          {showCounter && (
            <CounterQuoteForm
              rfqId={rfqId}
              quoteId={quote.quoteId}
              currentUnitPriceUsd={
                quote.unitPriceUsdMinor != null ? (quote.unitPriceUsdMinor / 100).toFixed(2) : ""
              }
              currentLeadTimeDays={quote.leadTimeDays ?? undefined}
              counterAlreadySent={quote.status === "countered"}
              onCancel={() => setShowCounter(false)}
            />
          )}
        </section>
      )}
    </div>
  );
}

function AcceptQuoteForm({
  rfqId,
  quoteId,
  onCancel,
  onAccepted,
}: {
  rfqId: string;
  quoteId: string;
  onCancel: () => void;
  onAccepted: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState<QuoteActionState | undefined, FormData>(
    acceptQuote,
    undefined,
  );

  useEffect(() => {
    if (state?.ok && state.redirectTo) {
      onAccepted();
      router.push(state.redirectTo);
    }
  }, [state, router, onAccepted]);

  return (
    <form action={action} className="mt-4 flex flex-col gap-3">
      <input type="hidden" name="rfqId" value={rfqId} />
      <input type="hidden" name="quoteId" value={quoteId} />
      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Type your full name to sign
        </span>
        <input
          type="text"
          name="signatureName"
          required
          minLength={2}
          maxLength={120}
          placeholder="e.g. David Whitaker"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>
      <p className="text-caption text-stone">
        By signing, you accept the deal terms above + haat's Trade Terms. The other quotes on this
        RFQ are automatically declined.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 rounded-card px-4 py-2 font-medium transition-colors"
        >
          {pending ? "Signing…" : "Sign + accept"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Cancel
        </button>
      </div>
      {state?.message && !state.ok && (
        <p className="text-madder text-body-sm" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}

function CounterQuoteForm({
  rfqId,
  quoteId,
  currentUnitPriceUsd,
  currentLeadTimeDays,
  counterAlreadySent,
  onCancel,
}: {
  rfqId: string;
  quoteId: string;
  currentUnitPriceUsd: string;
  currentLeadTimeDays?: number;
  counterAlreadySent: boolean;
  onCancel: () => void;
}) {
  const [state, action, pending] = useActionState<QuoteActionState | undefined, FormData>(
    counterQuote,
    undefined,
  );

  if (counterAlreadySent) {
    return (
      <p className="text-body-sm text-stone mt-4">
        You've already sent a counter on this quote. Wait for the seller to respond.
      </p>
    );
  }

  return (
    <form action={action} className="mt-4 flex flex-col gap-3">
      <input type="hidden" name="rfqId" value={rfqId} />
      <input type="hidden" name="quoteId" value={quoteId} />

      <p className="text-body-sm text-stone">
        Change at least one term. One round only — the seller's next response either accepts your
        counter or sends fresh numbers.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Counter price (USD)
          </span>
          <input
            type="text"
            name="unitPriceUsd"
            inputMode="decimal"
            placeholder={currentUnitPriceUsd ? `was ${currentUnitPriceUsd}` : "1.85"}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Counter lead time (days)
          </span>
          <input
            type="number"
            name="leadTimeDays"
            min={1}
            max={365}
            placeholder={currentLeadTimeDays != null ? `was ${currentLeadTimeDays}` : "21"}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <fieldset>
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          Acceptable payment terms (override)
        </legend>
        <div className="flex flex-wrap gap-2">
          {RFQ_PAYMENT_TERMS.map((term) => (
            <label
              key={term.value}
              className="border-mist bg-paper hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper text-body-sm inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 transition-colors"
            >
              <input type="checkbox" name="paymentTerms" value={term.value} className="sr-only" />
              {term.label}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          Notes (optional)
        </span>
        <textarea
          name="notes"
          rows={3}
          maxLength={1_000}
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 rounded-card px-4 py-2 font-medium transition-colors"
        >
          {pending ? "Sending…" : "Send counter"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="text-body-sm text-stone hover:text-ink underline-offset-4 hover:underline"
        >
          Cancel
        </button>
      </div>
      {state?.message && (
        <p
          className={`text-body-sm ${state.ok ? "text-sage" : "text-madder"}`}
          role={state.ok ? "status" : "alert"}
        >
          {state.message}
        </p>
      )}
    </form>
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
