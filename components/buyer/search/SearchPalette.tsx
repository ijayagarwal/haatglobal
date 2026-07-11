"use client";

/**
 * <SearchPalette /> — Design System v2 §13 / Spec §7.
 *
 * Search box that opens from the BuyerNav magnifying-glass button or via
 * ⌘K / Ctrl+K. Built on Radix Dialog (focus trap + ESC + inert background
 * for free) instead of cmdk to avoid a 10kb dep — at MVP the palette is
 * just an input + a recents row + a suggestions row + submit-to-/search.
 *
 * Suggested queries are six hand-picked phrases that map onto the seeded
 * catalogue. They're labelled, not magical — each is a normal Link to the
 * /search URL with the q preset, so a "no JS" buyer still gets one-click
 * exploration.
 *
 * Recent queries persist to localStorage (max 5). We store only the
 * trimmed string + an `addedAt`; clearing one removes it from the list,
 * clearing the whole list nukes the key.
 *
 * No fuzzy-match-against-catalogue at MVP — that's the AI re-rank
 * territory we defer to BACKLOG. The palette is a launcher, not a
 * predictor.
 */

import { ArrowRight, MagnifyingGlass, X } from "@phosphor-icons/react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buildSearchHref } from "@/lib/buyer/search-query";

const STORAGE_KEY = "haat-recent-searches";
const MAX_RECENT = 5;

// Keep these pointed at what the live catalogue actually stocks (the two
// worlds: fabric & textiles, jewellery & gems) — a suggestion that returns
// zero results reads as "search is broken".
const SUGGESTED: Array<{ q: string; label: string }> = [
  { q: "silk saree", label: "Silk sarees" },
  { q: "kurta", label: "Kurtas" },
  { q: "dupatta", label: "Dupattas" },
  { q: "necklace", label: "Necklaces" },
  { q: "gemstone", label: "Loose gemstones" },
  { q: "leather bag", label: "Leather bags" },
];

export function SearchPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [value, setValue] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  // Read recents on open so it stays fresh across sessions / tabs.
  useEffect(() => {
    if (!open) return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecents(parsed.filter((x): x is string => typeof x === "string").slice(0, MAX_RECENT));
        }
      }
    } catch {
      // ignore malformed localStorage — drop quietly.
    }
    // Focus after a tick so Radix has mounted the content.
    const id = window.setTimeout(() => inputRef.current?.focus(), 50);
    return () => window.clearTimeout(id);
  }, [open]);

  // Global ⌘K / Ctrl+K → open palette.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const isToggle = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
      if (isToggle) {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  function commit(q: string) {
    const trimmed = q.trim();
    if (trimmed.length === 0) return;
    persistRecent(trimmed, recents, setRecents);
    onOpenChange(false);
    setValue("");
    router.push(buildSearchHref({ q: trimmed }));
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    commit(value);
  }

  function clearRecents() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setRecents([]);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          aria-label="Search the haat"
          className="bg-paper border-mist fixed start-1/2 top-[12vh] z-50 -translate-x-1/2 w-[92vw] max-w-xl rounded-card border shadow-xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
        >
          <DialogPrimitive.Title className="sr-only">Search</DialogPrimitive.Title>

          <form
            onSubmit={onSubmit}
            className="border-mist flex items-center gap-3 border-b px-5 py-4"
          >
            <MagnifyingGlass size={20} weight="light" className="text-stone shrink-0" aria-hidden />
            <input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search makers, regions, materials…"
              aria-label="Search query"
              className="text-body text-ink placeholder:text-stone/60 w-full bg-transparent outline-none"
            />
            <DialogPrimitive.Close
              // 44×44 tap target matches the Sheet's close button and
              // every other utility icon in the buyer nav — was p-1
              // (~24×24), too small for touch.
              className="text-stone hover:bg-bone-d hover:text-ink rounded-input -me-2 inline-flex h-11 w-11 shrink-0 items-center justify-center"
              aria-label="Close"
            >
              <X size={18} />
            </DialogPrimitive.Close>
          </form>

          <div className="flex flex-col gap-5 px-5 py-5">
            {recents.length > 0 && (
              <section>
                <header className="text-label text-stone mb-2 flex items-center justify-between uppercase tracking-[1.5px]">
                  <span>Recent</span>
                  <button
                    type="button"
                    onClick={clearRecents}
                    className="text-caption normal-case tracking-normal hover:text-ink underline-offset-4 hover:underline"
                  >
                    Clear
                  </button>
                </header>
                <ul className="flex flex-col gap-1">
                  {recents.map((q) => (
                    <li key={q}>
                      <button
                        type="button"
                        onClick={() => commit(q)}
                        className="hover:bg-bone-d -mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xs px-2 py-1.5 text-start"
                      >
                        <span className="text-body-sm text-ink truncate">{q}</span>
                        <ArrowRight
                          size={14}
                          weight="light"
                          className="text-stone shrink-0"
                          aria-hidden
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <p className="text-label text-stone mb-2 uppercase tracking-[1.5px]">Suggested</p>
              <ul className="flex flex-wrap gap-2">
                {SUGGESTED.map((s) => (
                  <li key={s.q}>
                    <Link
                      href={buildSearchHref({ q: s.q })}
                      onClick={() => onOpenChange(false)}
                      className="border-mist hover:border-ink rounded-xs border bg-paper px-3 py-1.5 text-body-sm text-ink"
                    >
                      {s.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <p className="text-caption text-stone border-mist mt-2 border-t pt-3">
              Tip — press{" "}
              <kbd className="bg-bone-d text-ink rounded-xs px-1.5 py-0.5 text-[10px] font-mono">
                ⌘ K
              </kbd>{" "}
              anywhere to bring this back.
            </p>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function persistRecent(q: string, current: string[], setRecents: (next: string[]) => void): void {
  const next = [q, ...current.filter((r) => r !== q)].slice(0, MAX_RECENT);
  setRecents(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota / privacy errors
  }
}
