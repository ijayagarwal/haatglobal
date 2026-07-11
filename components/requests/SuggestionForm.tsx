"use client";

/**
 * <SuggestionForm /> — free-text "what do you want, and how can we be
 * better?" box on /c. Captures both product requests (crafts not even in
 * the taxonomy) and improvement feedback. Goes to the admin demand
 * dashboard.
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toaster";
import { suggestCategory } from "@/lib/category-requests/actions";

export function SuggestionForm() {
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, startTransition] = useTransition();

  function submit() {
    const trimmed = text.trim();
    if (trimmed.length < 2) {
      toast.error("Tell us what you'd like to see.");
      return;
    }
    startTransition(async () => {
      const res = await suggestCategory(trimmed);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setText("");
      setSent(true);
      toast.success("Thank you — we're listening.");
    });
  }

  if (sent) {
    return (
      <p className="text-body text-stone leading-relaxed">
        Got it — thank you. Want to add another?{" "}
        <button
          type="button"
          onClick={() => setSent(false)}
          className="text-ink underline underline-offset-4 hover:text-madder"
        >
          Suggest something else
        </button>
        .
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        maxLength={500}
        aria-label="What would you like to see, or what could we do better?"
        placeholder="e.g. “Carry Pashmina shawls”, “add larger sizes”, or “checkout felt slow”…"
        className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2.5 outline-none"
      />
      <div>
        <Button onClick={submit} isLoading={pending} variant="primary-ink" size="md">
          Send it to us
        </Button>
      </div>
    </div>
  );
}
