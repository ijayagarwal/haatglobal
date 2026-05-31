"use client";

/**
 * AddressEditor — client wrapper around the address-actions server
 * actions for /account/addresses. Renders one open editor at a time:
 *   • new        — collapsed by default; "Add address" expands.
 *   • existing   — display row with "Edit" → expands inline editor.
 *
 * Form fields match the checkout AddressForm — same Zod allow-list for
 * countries, same labels. We keep this separate from the checkout form
 * to avoid hard-coupling (the checkout one tracks shipping option +
 * contact too; the book is address-only).
 */

import { cloneElement, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import {
  createAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
} from "@/lib/account/address-actions";
import { CHECKOUT_COUNTRIES } from "@/lib/checkout/schema";
import type { BuyerAddress } from "@/lib/db/schema";

type Draft = {
  label: string;
  fullName: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: (typeof CHECKOUT_COUNTRIES)[number];
};

function emptyDraft(country: (typeof CHECKOUT_COUNTRIES)[number] = "US"): Draft {
  return {
    label: "",
    fullName: "",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postalCode: "",
    country,
  };
}

function fromAddress(a: BuyerAddress): Draft {
  return {
    label: a.label ?? "",
    fullName: a.fullName,
    line1: a.line1,
    line2: a.line2 ?? "",
    city: a.city,
    region: a.region,
    postalCode: a.postalCode,
    country: a.country as (typeof CHECKOUT_COUNTRIES)[number],
  };
}

export function AddressEditor({
  addresses,
  defaultCountry,
}: {
  addresses: BuyerAddress[];
  defaultCountry: (typeof CHECKOUT_COUNTRIES)[number];
}) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft(defaultCountry));
  const [isPending, startTransition] = useTransition();

  function startNew() {
    setDraft(emptyDraft(defaultCountry));
    setEditing("new");
  }

  function startEdit(addr: BuyerAddress) {
    setDraft(fromAddress(addr));
    setEditing(addr.id);
  }

  function cancel() {
    setEditing(null);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (editing === "new") {
      startTransition(async () => {
        const result = await createAddress(draft);
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        toast.success("Address saved.");
        setEditing(null);
      });
    } else if (editing) {
      startTransition(async () => {
        const result = await updateAddress({ ...draft, id: editing });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        toast.success("Address updated.");
        setEditing(null);
      });
    }
  }

  function remove(id: string) {
    startTransition(async () => {
      const result = await deleteAddress({ id });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.info("Address removed.");
    });
  }

  function makeDefault(id: string) {
    startTransition(async () => {
      const result = await setDefaultAddress({ id });
      if (!result.ok) toast.error(result.message);
    });
  }

  return (
    <div className="flex flex-col gap-5">
      {addresses.length === 0 ? (
        <p className="text-body text-stone">No addresses saved yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {addresses.map((a) => (
            <li
              key={a.id}
              className="border-mist bg-paper rounded-card flex flex-col gap-3 border p-5"
            >
              {editing === a.id ? (
                <Form
                  draft={draft}
                  setDraft={setDraft}
                  onSubmit={submit}
                  onCancel={cancel}
                  isPending={isPending}
                  submitLabel="Save changes"
                />
              ) : (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="text-body-sm text-ink">
                    <p className="font-serif text-body">
                      {a.label && <span className="text-stone">{a.label} · </span>}
                      {a.fullName}
                    </p>
                    <p className="text-stone mt-1">
                      {a.line1}
                      {a.line2 ? `, ${a.line2}` : ""}
                      <br />
                      {a.city}, {a.region} {a.postalCode}
                      <br />
                      {a.country}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5">
                    {a.isDefault ? (
                      <span className="bg-sage-l text-sage text-caption rounded-pill px-2 py-0.5 font-medium uppercase tracking-[0.5px]">
                        Default
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => makeDefault(a.id)}
                        disabled={isPending}
                        className="text-caption text-stone hover:text-ink underline-offset-4 hover:underline"
                      >
                        Make default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => startEdit(a)}
                      disabled={isPending || editing !== null}
                      className="text-caption text-stone hover:text-ink underline-offset-4 hover:underline disabled:opacity-50"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(a.id)}
                      disabled={isPending}
                      className="text-caption text-madder/80 hover:text-madder underline-offset-4 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {editing === "new" ? (
        <section className="border-mist bg-paper rounded-card border p-5">
          <Form
            draft={draft}
            setDraft={setDraft}
            onSubmit={submit}
            onCancel={cancel}
            isPending={isPending}
            submitLabel="Save address"
          />
        </section>
      ) : (
        <Button variant="secondary" size="md" onClick={startNew} disabled={editing !== null}>
          Add address
        </Button>
      )}
    </div>
  );
}

function Form({
  draft,
  setDraft,
  onSubmit,
  onCancel,
  isPending,
  submitLabel,
}: {
  draft: Draft;
  setDraft: (next: Draft) => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  isPending: boolean;
  submitLabel: string;
}) {
  function set<K extends keyof Draft>(field: K, value: Draft[K]) {
    setDraft({ ...draft, [field]: value });
  }
  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <Field id="label" label="Label (optional)" className="sm:col-span-2">
        <input
          id="label"
          type="text"
          value={draft.label}
          onChange={(e) => set("label", e.target.value)}
          placeholder="e.g. Home or Mum's place"
        />
      </Field>
      <Field id="fullName" label="Recipient name" className="sm:col-span-2">
        <input
          id="fullName"
          type="text"
          required
          value={draft.fullName}
          onChange={(e) => set("fullName", e.target.value)}
        />
      </Field>
      <Field id="line1" label="Street address" className="sm:col-span-2">
        <input
          id="line1"
          type="text"
          required
          value={draft.line1}
          onChange={(e) => set("line1", e.target.value)}
        />
      </Field>
      <Field id="line2" label="Apartment, suite (optional)" className="sm:col-span-2">
        <input
          id="line2"
          type="text"
          value={draft.line2}
          onChange={(e) => set("line2", e.target.value)}
        />
      </Field>
      <Field id="city" label="City">
        <input
          id="city"
          type="text"
          required
          value={draft.city}
          onChange={(e) => set("city", e.target.value)}
        />
      </Field>
      <Field id="region" label="State / region">
        <input
          id="region"
          type="text"
          required
          value={draft.region}
          onChange={(e) => set("region", e.target.value)}
        />
      </Field>
      <Field id="postalCode" label="Postal / ZIP">
        <input
          id="postalCode"
          type="text"
          required
          value={draft.postalCode}
          onChange={(e) => set("postalCode", e.target.value)}
        />
      </Field>
      <Field id="country" label="Country">
        <select
          id="country"
          value={draft.country}
          onChange={(e) => set("country", e.target.value as (typeof CHECKOUT_COUNTRIES)[number])}
        >
          {CHECKOUT_COUNTRIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </Field>

      <div className="border-mist sm:col-span-2 flex flex-wrap gap-3 border-t pt-3">
        <Button type="submit" variant="primary-ink" size="md" disabled={isPending}>
          {isPending ? "Saving…" : submitLabel}
        </Button>
        <button
          type="button"
          onClick={onCancel}
          className="text-stone hover:text-ink text-body-sm underline-offset-4 hover:underline"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

const FIELD_INPUT_CLASS =
  "border-mist bg-paper text-body h-11 w-full rounded-xs border px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-madder";

function Field({
  id,
  label,
  className,
  children,
}: {
  id: string;
  label: string;
  className?: string;
  children: React.ReactElement<{ className?: string }>;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className ?? ""}`}>
      <label htmlFor={id} className="text-label text-stone uppercase tracking-[1.5px]">
        {label}
      </label>
      {cloneElement(children, {
        className: `${FIELD_INPUT_CLASS} ${children.props.className ?? ""}`,
      })}
    </div>
  );
}
