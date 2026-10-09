"use client";

/**
 * <BulkListingUploader /> — CSV bulk-listing flow for sellers.
 *
 * Pick a CSV → it's parsed + validated in the browser with the SAME schema
 * the server uses, so the seller sees a row-by-row preview (ready vs. needs
 * fixing) before anything is created. On confirm, the raw records go to the
 * bulkCreateListings action, which re-validates and inserts one draft per
 * valid row. Photos + publish happen per listing afterwards in the normal
 * editor — bulk only speeds up the data entry.
 */

import {
  ArrowClockwise,
  CheckCircle,
  DownloadSimple,
  UploadSimple,
  WarningCircle,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { subcategoriesFor } from "@/lib/categories/subcategories";
import { type BulkCreateResult, bulkCreateListings } from "@/lib/seller/bulk-actions";
import { csvToRecords } from "@/lib/seller/bulk-csv";
import {
  type BulkRowResult,
  bulkTemplateCsv,
  MAX_BULK_ROWS,
  missingRequiredHeaders,
  validateBulkRecords,
} from "@/lib/seller/bulk-listing";

export function BulkListingUploader({
  categories,
}: {
  categories: Array<{ slug: string; nameEn: string }>;
}) {
  const slugSet = useMemo(() => new Set(categories.map((c) => c.slug)), [categories]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [headerError, setHeaderError] = useState<string | null>(null);
  const [records, setRecords] = useState<Array<Record<string, string>> | null>(null);
  const [rows, setRows] = useState<BulkRowResult[] | null>(null);
  const [result, setResult] = useState<BulkCreateResult | null>(null);
  const [isPending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  const readyCount = rows?.filter((r) => r.ok).length ?? 0;
  const invalidCount = rows?.filter((r) => !r.ok).length ?? 0;

  function reset() {
    setFileName(null);
    setHeaderError(null);
    setRecords(null);
    setRows(null);
    setResult(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleFile(file: File) {
    setResult(null);
    setFileName(file.name);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setHeaderError("Couldn't read that file. Save it as CSV and try again.");
      setRecords(null);
      setRows(null);
      return;
    }
    const { headers, records: recs } = csvToRecords(text);
    const missing = missingRequiredHeaders(headers);
    if (missing.length > 0) {
      setHeaderError(
        `Missing column${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}. Download the template for the exact header row.`,
      );
      setRecords(null);
      setRows(null);
      return;
    }
    if (recs.length === 0) {
      setHeaderError("No product rows found below the header row.");
      setRecords(null);
      setRows(null);
      return;
    }
    if (recs.length > MAX_BULK_ROWS) {
      setHeaderError(
        `That file has ${recs.length} rows — import up to ${MAX_BULK_ROWS} at a time.`,
      );
      setRecords(null);
      setRows(null);
      return;
    }
    setHeaderError(null);
    setRecords(recs);
    setRows(validateBulkRecords(recs, slugSet));
  }

  function downloadTemplate() {
    const blob = new Blob([bulkTemplateCsv()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "haat-bulk-listings-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function onCreate() {
    if (!records) return;
    startTransition(async () => {
      const res = await bulkCreateListings(records);
      setResult(res);
      if (res.ok) {
        toast.success(
          res.created === 0
            ? "No drafts created — fix the flagged rows."
            : `${res.created} draft${res.created === 1 ? "" : "s"} created.`,
        );
      } else {
        toast.error(res.message);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Success screen
  // -------------------------------------------------------------------------
  if (result?.ok && result.created > 0) {
    return (
      <div className="border-mist bg-paper rounded-card border p-6">
        <p className="text-sage mb-2 inline-flex items-center gap-2 text-body font-medium">
          <CheckCircle size={22} weight="fill" aria-hidden />
          {result.created} draft{result.created === 1 ? "" : "s"} created.
        </p>
        <p className="text-body-sm text-stone mb-5 max-w-prose">
          They're saved as drafts. Add photos and publish each from your listings — every listing
          still passes our usual checks before it goes live.
          {result.failed.length > 0 &&
            ` ${result.failed.length} row${result.failed.length === 1 ? "" : "s"} couldn't be imported (below).`}
        </p>
        {result.failed.length > 0 && <FailedRows failed={result.failed} />}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/seller/listings?status=draft">
            <Button variant="primary-ink" size="md">
              Go to drafts
            </Button>
          </Link>
          <Button variant="secondary" size="md" onClick={reset}>
            Import another file
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Step 1 — template + reference */}
      <section className="border-mist bg-paper rounded-card border p-6">
        <h2 className="font-serif text-h4 text-ink mb-2">1 · Start from the template</h2>
        <p className="text-body-sm text-stone mb-4 max-w-prose">
          Download the CSV, fill one product per row, and keep the header row exactly as-is. The
          example row shows the format — replace or delete it before importing. Up to{" "}
          {MAX_BULK_ROWS} products per file.
        </p>
        <Button variant="secondary" size="md" onClick={downloadTemplate}>
          <DownloadSimple size={18} weight="regular" />
          Download CSV template
        </Button>

        <details className="mt-5">
          <summary className="text-body-sm text-ink cursor-pointer select-none">
            Valid categories, shelves &amp; sizes
          </summary>
          <p className="text-caption text-stone mt-2 mb-3">
            Put one of these in <code className="font-mono">category_slug</code>, and its shelf in{" "}
            <code className="font-mono">subcategory_slug</code>. Not listed? Leave both blank and
            name your craft in <code className="font-mono">custom_category</code>.
          </p>
          <ul className="flex flex-col gap-2">
            {categories.map((c) => {
              const shelves = subcategoriesFor(c.slug);
              return (
                <li key={c.slug} className="text-caption text-stone">
                  <code className="text-ink font-mono">{c.slug}</code> — {c.nameEn}
                  {shelves.length > 0 && (
                    <span className="block ps-4">
                      shelves:{" "}
                      {shelves.map((s, i) => (
                        <span key={s.slug}>
                          {i > 0 && ", "}
                          <code className="text-ink font-mono">{s.slug}</code>
                          {s.requiresSize ? "*" : ""}
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-caption text-stone mt-3">
            * clothing shelves need <code className="font-mono">sizes</code> (e.g.{" "}
            <code className="font-mono">S,M,L,XL</code>) — each size becomes a variant, and{" "}
            <code className="font-mono">stock_qty</code> counts <em>per size</em>.
          </p>
        </details>

        <details className="mt-3">
          <summary className="text-body-sm text-ink cursor-pointer select-none">
            Weight &amp; size — decimals and units
          </summary>
          <ul className="text-caption text-stone mt-2 flex flex-col gap-1.5">
            <li>
              <code className="text-ink font-mono">weight</code> with{" "}
              <code className="text-ink font-mono">weight_unit</code> —{" "}
              <code className="font-mono">g</code>, <code className="font-mono">kg</code>,{" "}
              <code className="font-mono">mg</code>, <code className="font-mono">ct</code> (carats),{" "}
              <code className="font-mono">oz</code> or <code className="font-mono">lb</code>.
              Decimals are fine: <code className="font-mono">1.25</code> +{" "}
              <code className="font-mono">ct</code> for a gemstone. Blank unit means grams.
            </li>
            <li>
              <code className="text-ink font-mono">length</code>,{" "}
              <code className="text-ink font-mono">width</code>,{" "}
              <code className="text-ink font-mono">height</code> with{" "}
              <code className="text-ink font-mono">dimension_unit</code> —{" "}
              <code className="font-mono">cm</code>, <code className="font-mono">mm</code> or{" "}
              <code className="font-mono">in</code>. Blank unit means cm.
            </li>
            <li>
              Files from the older template (<code className="font-mono">weight_g</code>,{" "}
              <code className="font-mono">length_cm</code>…) still import as grams and cm.
            </li>
          </ul>
        </details>

        <details className="mt-3">
          <summary className="text-body-sm text-ink cursor-pointer select-none">
            Wholesale &amp; private notes (optional columns)
          </summary>
          <ul className="text-caption text-stone mt-2 flex flex-col gap-1.5">
            <li>
              <code className="text-ink font-mono">rfq_enabled</code> —{" "}
              <code className="font-mono">yes</code>/<code className="font-mono">no</code>. Lets
              buyers request a bulk quote. Set <code className="font-mono">rfq_min_qty</code> to the
              minimum units.
            </li>
            <li>
              <code className="text-ink font-mono">bulk_only</code> —{" "}
              <code className="font-mono">yes</code> for wholesale-only pieces: no single-order
              add-to-cart, quote requests only. Implies{" "}
              <code className="font-mono">rfq_enabled</code>, so set{" "}
              <code className="font-mono">rfq_min_qty</code> too.
            </li>
            <li>
              <code className="text-ink font-mono">seller_note</code> — a private note only you see,
              shown to you when an order comes in (shelf location, packing notes…).
            </li>
            <li>
              <code className="text-ink font-mono">image_urls</code> — direct{" "}
              <code className="font-mono">https://</code> links to photos you already host,
              separated by commas or <code className="font-mono">|</code>. Up to 10; the first is
              the hero. A CSV can't carry files, so this is the only way rows arrive with photos —
              otherwise add them per listing afterwards.
            </li>
          </ul>
        </details>
      </section>

      {/* Step 2 — upload */}
      <section className="border-mist bg-paper rounded-card border p-6">
        <h2 className="font-serif text-h4 text-ink mb-2">2 · Upload your file</h2>
        <p className="text-body-sm text-stone mb-4 max-w-prose">
          We'll check every row and show you what's ready before anything is created.
        </p>

        <label className="border-mist hover:border-stone flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border border-dashed px-6 py-10 text-center transition-colors">
          <UploadSimple size={28} weight="light" className="text-stone" aria-hidden />
          <span className="text-body-sm text-ink font-medium">
            {fileName ? fileName : "Choose a CSV file"}
          </span>
          <span className="text-caption text-stone">or drag it here</span>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFile(f);
            }}
          />
        </label>

        {headerError && (
          <p className="text-madder mt-3 inline-flex items-start gap-2 text-body-sm" role="alert">
            <WarningCircle size={18} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
            {headerError}
          </p>
        )}
      </section>

      {/* Step 3 — preview + confirm */}
      {rows && (
        <section className="border-mist bg-paper rounded-card border p-6">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-serif text-h4 text-ink">3 · Review {rows.length} rows</h2>
            <p className="text-body-sm text-stone">
              <span className="text-sage font-medium">{readyCount} ready</span>
              {invalidCount > 0 && (
                <>
                  {" · "}
                  <span className="text-madder font-medium">{invalidCount} need fixing</span>
                </>
              )}
            </p>
          </div>

          <div className="border-mist overflow-x-auto rounded-card border">
            <table className="w-full border-collapse text-body-sm">
              <thead>
                <tr className="border-mist bg-bone-d/40 border-b">
                  <th className="text-label text-stone w-12 px-3 py-2 text-start uppercase tracking-[1px]">
                    Row
                  </th>
                  <th className="text-label text-stone px-3 py-2 text-start uppercase tracking-[1px]">
                    Product
                  </th>
                  <th className="text-label text-stone px-3 py-2 text-start uppercase tracking-[1px]">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rowNumber} className="border-mist border-b last:border-0 align-top">
                    <td className="text-stone px-3 py-2 font-mono tabular-nums">{r.rowNumber}</td>
                    <td className="text-ink px-3 py-2">{r.title || "(no title)"}</td>
                    <td className="px-3 py-2">
                      {r.ok ? (
                        <span className="text-sage inline-flex items-center gap-1.5">
                          <CheckCircle size={16} weight="fill" aria-hidden /> Ready
                        </span>
                      ) : (
                        <span className="text-madder">
                          <span className="inline-flex items-center gap-1.5 font-medium">
                            <WarningCircle size={16} weight="fill" aria-hidden /> Needs fixing
                          </span>
                          <span className="text-stone mt-0.5 block">
                            {r.errors.map((e) => e.message).join(" ")}
                          </span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {result?.ok && result.created === 0 && result.failed.length > 0 && (
            <p className="text-madder mt-4 text-body-sm" role="alert">
              Nothing imported — fix the flagged rows in your CSV and upload again.
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Button
              variant="primary-ink"
              size="md"
              onClick={onCreate}
              isLoading={isPending}
              disabled={readyCount === 0}
            >
              Create {readyCount} draft{readyCount === 1 ? "" : "s"}
            </Button>
            <button
              type="button"
              onClick={reset}
              className="text-body-sm text-stone hover:text-ink inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
            >
              <ArrowClockwise size={15} aria-hidden /> Start over
            </button>
            {invalidCount > 0 && (
              <span className="text-caption text-stone">
                Only the {readyCount} ready row{readyCount === 1 ? "" : "s"} will be created.
              </span>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function FailedRows({
  failed,
}: {
  failed: Array<{ rowNumber: number; title: string; errors: string[] }>;
}) {
  return (
    <div className="border-mist rounded-card border">
      <table className="w-full border-collapse text-body-sm">
        <tbody>
          {failed.map((f) => (
            <tr key={f.rowNumber} className="border-mist border-b last:border-0 align-top">
              <td className="text-stone w-12 px-3 py-2 font-mono tabular-nums">{f.rowNumber}</td>
              <td className="text-ink px-3 py-2">{f.title}</td>
              <td className="text-stone px-3 py-2">{f.errors.join(" ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
