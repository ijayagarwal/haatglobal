"use client";

import { useActionState } from "react";
import { replyToReview, type SellerReplyState } from "@/lib/reviews/seller-reply";

export function ReplyForm({ reviewId, existing }: { reviewId: string; existing?: string }) {
  const [state, action, pending] = useActionState<SellerReplyState | undefined, FormData>(
    replyToReview,
    undefined,
  );

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="reviewId" value={reviewId} />
      <label
        htmlFor={`reply-${reviewId}`}
        className="text-label text-stone uppercase tracking-[1.5px]"
      >
        {existing ? "Update your reply" : "Reply publicly"}
      </label>
      <textarea
        id={`reply-${reviewId}`}
        name="body"
        rows={3}
        required
        minLength={2}
        maxLength={1_000}
        defaultValue={existing ?? ""}
        placeholder="Thank the buyer or address the concern. Plain text; visible to everyone."
        className="border-mist bg-paper focus:border-ink text-body-sm rounded-card border px-3 py-2 outline-none"
      />
      <button
        type="submit"
        disabled={pending}
        className="border-ink text-ink hover:bg-ink hover:text-paper disabled:opacity-50 inline-flex items-center justify-center self-start rounded-card border px-4 py-1.5 text-body-sm font-medium transition-colors"
      >
        {pending ? "Posting…" : existing ? "Update reply" : "Post reply"}
      </button>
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
