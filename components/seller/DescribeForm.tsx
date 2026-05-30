"use client";

/**
 * Describe step — short textarea with a live character counter and inline
 * error. Re-uses the saveProductDescription action; redirect happens
 * server-side so the form just dispatches and the page transitions.
 */

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { type ListingActionState, saveProductDescription } from "@/lib/seller/listing-actions";

const initial: ListingActionState = { ok: false };
const MAX = 2000;

export function DescribeForm({
  productId,
  defaultValue,
}: {
  productId: string;
  defaultValue?: string | null;
}) {
  const [state, setState] = useState<ListingActionState>(initial);
  const [pending, startTransition] = useTransition();
  const [count, setCount] = useState(defaultValue?.length ?? 0);

  return (
    <form
      action={(fd) =>
        startTransition(async () => {
          const next = await saveProductDescription(initial, fd);
          // Successful path redirects server-side; we only land here on
          // validation errors or a server-level message.
          setState(next);
        })
      }
      className="flex flex-col gap-4"
      noValidate
    >
      <input type="hidden" name="productId" value={productId} />
      <div>
        <Label htmlFor="description" required>
          A few honest sentences about what this is
        </Label>
        <Textarea
          id="description"
          name="description"
          defaultValue={defaultValue ?? ""}
          rows={7}
          maxLength={MAX}
          placeholder="What it is, what it's made of, how it was made, who might use it."
          onChange={(e) => setCount(e.target.value.length)}
        />
        <div className="text-caption text-stone mt-1 flex items-center justify-between">
          <span>This becomes the seed for the AI-written listing.</span>
          <span className="font-mono">
            {count}/{MAX}
          </span>
        </div>
        <FieldError message={state.fieldErrors?.description} />
      </div>

      {state.message && !state.ok && (
        <p role="alert" className="text-caption text-brick">
          {state.message}
        </p>
      )}

      <div className="flex items-center justify-between">
        <span />
        <Button type="submit" size="lg" isLoading={pending}>
          Continue to category
        </Button>
      </div>
    </form>
  );
}
