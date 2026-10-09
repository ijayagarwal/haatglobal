"use client";

/**
 * <VariantsEditor /> — sizes, colours, SKUs, and per-variant stock.
 *
 * Flat-row editing: each row is one sellable variant (e.g. "Size: M").
 * Option type is free text so a textile seller writes "Size" and a
 * potter writes "Glaze" without us maintaining a taxonomy. The buyer
 * side groups rows into chip axes by the option type automatically.
 *
 * Saving is replace-all through saveProductVariants — removed rows are
 * deleted server-side. The Save button here is independent of the main
 * listing form so a variants change never re-submits price/title edits
 * the seller hasn't finished.
 */

import { Plus, Trash } from "@phosphor-icons/react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  type SaveVariantsResult,
  saveProductVariants,
  type VariantEditorRow,
} from "@/lib/seller/variant-actions";

type DraftRow = Omit<VariantEditorRow, "id"> & { id?: string; key: string };

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `row-${keyCounter}`;
}

function emptyRow(axisName: string): DraftRow {
  return {
    key: nextKey(),
    axisName,
    axisValue: "",
    sku: "",
    priceDeltaRupees: 0,
    stock: 0,
    available: true,
  };
}

export function VariantsEditor({
  productId,
  initialRows,
}: {
  productId: string;
  initialRows: VariantEditorRow[];
}) {
  const [rows, setRows] = useState<DraftRow[]>(initialRows.map((r) => ({ ...r, key: nextKey() })));
  const [result, setResult] = useState<SaveVariantsResult | null>(null);
  const [pending, startTransition] = useTransition();

  function patch(key: string, partial: Partial<DraftRow>) {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...partial } : r)));
  }

  function addRow() {
    // New rows inherit the last row's option type so "Size" carries down.
    const last = rows[rows.length - 1];
    setRows((prev) => [...prev, emptyRow(last?.axisName ?? "Size")]);
  }

  function removeRow(key: string) {
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  function save() {
    startTransition(async () => {
      const res = await saveProductVariants({
        productId,
        variants: rows.map((r) => ({
          id: r.id,
          axisName: r.axisName,
          axisValue: r.axisValue,
          sku: r.sku || undefined,
          priceDeltaRupees: r.priceDeltaRupees,
          stock: r.stock,
          available: r.available,
        })),
      });
      setResult(res);
    });
  }

  return (
    <section className="border-mist bg-paper rounded-card mt-10 border p-6">
      <h2 className="font-serif text-h3 text-ink mb-1">Variants &amp; inventory</h2>
      <p className="text-body-sm text-stone mb-6 max-w-prose">
        Sizes, colours, weights — one row per option a buyer can pick. Set stock per row; a row at 0
        shows as sold out. Price difference is added to (or taken off) your price — it's what you
        receive extra for that option, and haat's margin applies on top for buyers the same way.
        Leave this section empty if the piece comes one way.
      </p>

      {rows.length > 0 && (
        <div className="flex flex-col gap-3">
          {/* Header row — desktop only; mobile rows are self-labelled. */}
          <div className="text-caption text-stone hidden gap-2 uppercase tracking-[1px] md:grid md:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_90px_70px_60px_36px]">
            <span>Option</span>
            <span>Value</span>
            <span>SKU (optional)</span>
            <span>+/− ₹</span>
            <span>Stock</span>
            <span>Live</span>
            <span />
          </div>

          {rows.map((r, i) => (
            <div
              key={r.key}
              className="border-mist grid grid-cols-2 items-center gap-2 rounded-xs border p-3 md:grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_90px_70px_60px_36px] md:border-0 md:p-0"
            >
              <Input
                aria-label="Option type"
                placeholder="Size"
                value={r.axisName}
                onChange={(e) => patch(r.key, { axisName: e.target.value })}
                maxLength={24}
              />
              <Input
                aria-label="Option value"
                placeholder="M"
                value={r.axisValue}
                onChange={(e) => patch(r.key, { axisValue: e.target.value })}
                maxLength={48}
              />
              <Input
                aria-label="SKU"
                placeholder="SKU"
                value={r.sku}
                onChange={(e) => patch(r.key, { sku: e.target.value })}
                maxLength={64}
                className="font-mono"
              />
              <Input
                aria-label="Price difference in rupees"
                type="number"
                inputMode="numeric"
                value={r.priceDeltaRupees}
                onChange={(e) => patch(r.key, { priceDeltaRupees: Number(e.target.value) || 0 })}
                className="font-mono"
              />
              <Input
                aria-label="Stock"
                type="number"
                inputMode="numeric"
                min={0}
                value={r.stock}
                onChange={(e) => patch(r.key, { stock: Math.max(0, Number(e.target.value) || 0) })}
                className="font-mono"
              />
              <label className="text-body-sm text-ink flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={r.available}
                  onChange={(e) => patch(r.key, { available: e.target.checked })}
                />
                <span className="md:sr-only">Live</span>
              </label>
              <button
                type="button"
                onClick={() => removeRow(r.key)}
                aria-label={`Remove variant ${r.axisValue || i + 1}`}
                className="text-stone hover:text-brick inline-flex h-9 w-9 items-center justify-center justify-self-end"
              >
                <Trash size={16} />
              </button>
              {result && !result.ok && result.rowErrors?.[i] && (
                <p className="text-caption text-brick col-span-2 md:col-span-7">
                  {result.rowErrors[i]}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" size="sm" onClick={addRow}>
          <Plus size={16} />
          Add variant
        </Button>
        <Button type="button" size="sm" onClick={save} isLoading={pending}>
          Save variants
        </Button>
        {result?.ok && (
          <p role="status" className="text-caption text-sage">
            Saved {result.count} variant{result.count === 1 ? "" : "s"}.
          </p>
        )}
        {result && !result.ok && !result.rowErrors && (
          <p role="alert" className="text-caption text-brick">
            {result.message}
          </p>
        )}
      </div>
    </section>
  );
}
