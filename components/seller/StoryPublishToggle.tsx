"use client";

/**
 * Publish / unpublish the story to /sellers/{slug}. Tiny client form so the
 * toggle is one tap, no full page navigation.
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { type StoryActionState, setStoryPublished } from "@/lib/seller/story-actions";

const initial: StoryActionState = { ok: false };

export function StoryPublishToggle({ isPublished, slug }: { isPublished: boolean; slug: string }) {
  const [state, setState] = useState<StoryActionState>(initial);
  const [pending, startTransition] = useTransition();

  function toggle() {
    const fd = new FormData();
    fd.set("publish", isPublished ? "false" : "true");
    startTransition(async () => {
      const next = await setStoryPublished(initial, fd);
      setState(next);
    });
  }

  return (
    <div className="border-mist bg-paper rounded-card flex flex-wrap items-center justify-between gap-4 border p-5">
      <div className="min-w-0">
        <p className="text-body text-ink">{isPublished ? "Live on haat" : "Not yet published"}</p>
        <p className="text-caption text-stone mt-0.5 font-mono truncate">/sellers/{slug}</p>
        {state.message && (
          <p
            role={state.ok ? "status" : "alert"}
            className={`text-caption mt-1 ${state.ok ? "text-sage" : "text-brick"}`}
          >
            {state.message}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant={isPublished ? "secondary" : "primary-ink"}
        isLoading={pending}
        onClick={toggle}
      >
        {isPublished ? "Unpublish" : "Publish story"}
      </Button>
    </div>
  );
}
