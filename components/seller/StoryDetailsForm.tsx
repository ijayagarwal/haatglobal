"use client";

/**
 * Story details — bio + craft + origin + languages.
 *
 * Plain useTransition + setState pattern (same as the KYC verifier forms);
 * resets to the success message after a save. Inline field errors via
 * <FieldError />. ChipMultiSelect re-used from C012.
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { ChipMultiSelect } from "@/components/ui/ChipMultiSelect";
import { FieldError, FieldHint } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { SELLER_LANGUAGES } from "@/lib/seller/schemas";
import { type StoryActionState, saveStoryDetails } from "@/lib/seller/story-actions";

const initial: StoryActionState = { ok: false };

export function StoryDetailsForm({
  defaults,
}: {
  defaults: {
    craft: string | null;
    bio: string | null;
    originStory: string | null;
    languagesSpoken: string[];
  };
}) {
  const [state, setState] = useState<StoryActionState>(initial);
  const [pending, startTransition] = useTransition();

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await saveStoryDetails(initial, fd);
          setState(next);
        })
      }
      className="flex flex-col gap-5"
      noValidate
    >
      <div>
        <Label htmlFor="craft">Craft</Label>
        <Input
          id="craft"
          name="craft"
          defaultValue={defaults.craft ?? ""}
          placeholder="Banaras silk weaver · Blue-pottery studio"
          maxLength={120}
        />
        <FieldHint>One short line — sits under your name on the public page.</FieldHint>
        <FieldError message={state.fieldErrors?.craft} />
      </div>

      <div>
        <Label htmlFor="bio">Bio</Label>
        <Textarea
          id="bio"
          name="bio"
          defaultValue={defaults.bio ?? ""}
          rows={5}
          placeholder="A few honest sentences. Who you are, what you make, who taught you."
          maxLength={2000}
        />
        <FieldError message={state.fieldErrors?.bio} />
      </div>

      <div>
        <Label htmlFor="originStory">Origin story (optional)</Label>
        <Textarea
          id="originStory"
          name="originStory"
          defaultValue={defaults.originStory ?? ""}
          rows={6}
          placeholder="A longer story — your family's craft, your workshop, your training. We give this room on the page."
          maxLength={4000}
        />
        <FieldError message={state.fieldErrors?.originStory} />
      </div>

      <div>
        <Label htmlFor="languagesSpoken">Languages you speak</Label>
        <ChipMultiSelect
          name="languagesSpoken"
          options={SELLER_LANGUAGES.map((l) => ({ value: l.value, label: l.label }))}
          defaultValue={defaults.languagesSpoken}
        />
        <FieldError message={state.fieldErrors?.languagesSpoken} />
      </div>

      <div className="flex items-center gap-4">
        <Button type="submit" isLoading={pending}>
          Save details
        </Button>
        {state.ok && state.message && (
          <p role="status" className="text-caption text-sage">
            {state.message}
          </p>
        )}
        {!state.ok && state.message && (
          <p role="alert" className="text-caption text-brick">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
