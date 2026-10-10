"use client";

import { useRouter } from "next/navigation";
import { type ReactNode, useTransition } from "react";

/**
 * The browse filter form. Without JavaScript it's a plain GET form (works
 * everywhere); with it, submitting becomes a client-side navigation with a
 * clean URL — empty fields and the page's default sort are left out, and
 * the scroll position is kept.
 *
 * On wide screens a toggle (radio, checkbox, select) applies the moment it
 * changes. On phones the filters sit in a drawer, so the buyer sets several
 * and taps "Show results" once instead of the drawer closing on every tap.
 */
export function FilterForm({
  action,
  defaultSort,
  updatingLabel,
  className,
  children,
}: {
  /** Path the filters apply to, e.g. "/c/handwoven-textiles" or "/search". */
  action: string;
  /** The sort the page uses when none is given — omitted from the URL. */
  defaultSort: string;
  updatingLabel: string;
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function apply(form: HTMLFormElement) {
    const params = new URLSearchParams();
    for (const [key, raw] of new FormData(form)) {
      if (typeof raw !== "string") continue;
      const value = raw.trim();
      if (value === "") continue;
      if (key === "sort" && value === defaultSort) continue;
      params.append(key, value);
    }
    // A price currency with no price is noise.
    if (!params.has("pmin") && !params.has("pmax")) params.delete("pcur");
    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `${action}?${qs}` : action, { scroll: false });
    });
  }

  return (
    <form
      action={action}
      method="get"
      aria-busy={pending || undefined}
      className={`${className ?? ""} transition-opacity ${pending ? "opacity-60" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        apply(e.currentTarget);
      }}
      onChange={(e) => {
        const target = e.target;
        const isToggle =
          target instanceof HTMLSelectElement ||
          (target instanceof HTMLInputElement &&
            (target.type === "radio" || target.type === "checkbox"));
        if (!isToggle) return;
        if (!window.matchMedia("(min-width: 768px)").matches) return;
        apply(e.currentTarget);
      }}
    >
      <p role="status" className="sr-only">
        {pending ? updatingLabel : ""}
      </p>
      {children}
    </form>
  );
}
