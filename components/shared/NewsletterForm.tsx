"use client";

/**
 * Newsletter signup — footer form. useActionState against subscribeNewsletter;
 * shows inline confirmation/error in the brand voice. No promotions, as
 * promised in the prompt copy.
 */

import { useActionState } from "react";
import { t } from "@/lib/i18n/t";
import { type NewsletterState, subscribeNewsletter } from "@/lib/newsletter/actions";

const initial: NewsletterState = { ok: false };

export function NewsletterForm() {
  const [state, action, pending] = useActionState(subscribeNewsletter, initial);

  return (
    <form
      action={action}
      className="flex w-full max-w-[420px] flex-col gap-3"
      aria-label="Newsletter signup"
    >
      <label htmlFor="footer-newsletter-email" className="text-body-sm text-stone">
        {t("footer.newsletterPrompt")}
      </label>

      {state.ok ? (
        <p role="status" className="text-body-sm text-sage">
          {state.message}
        </p>
      ) : (
        <>
          <div className="flex gap-2">
            <input
              id="footer-newsletter-email"
              type="email"
              name="email"
              required
              placeholder="your@email.com"
              autoComplete="email"
              className="border-ink bg-paper text-ink placeholder:text-stone focus:border-madder rounded-input flex-1 border-b px-0 py-2 text-base outline-none"
            />
            <button
              type="submit"
              disabled={pending}
              className="bg-ink text-paper rounded-button hover:bg-ink-soft px-4 py-2 text-[14px] font-medium disabled:opacity-60"
            >
              {t("footer.subscribe")}
            </button>
          </div>
          {state.message && (
            <p role="alert" className="text-caption text-brick">
              {state.message}
            </p>
          )}
        </>
      )}
    </form>
  );
}
