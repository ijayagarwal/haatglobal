"use server";

/**
 * Newsletter subscription Server Action. Validates the email, upserts into
 * mailing_list (idempotent on email — re-subscribing clears any prior
 * unsubscribe), and returns a small state for inline feedback.
 */

import { z } from "zod";
import { emailSchema } from "@/lib/auth/schemas";
import { db } from "@/lib/db/client";
import { mailingList } from "@/lib/db/schema";

export type NewsletterState = { ok: boolean; message?: string };

const schema = z.object({ email: emailSchema, source: z.string().default("footer") });

export async function subscribeNewsletter(
  _prev: NewsletterState,
  formData: FormData,
): Promise<NewsletterState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    source: formData.get("source") ?? "footer",
  });
  if (!parsed.success) {
    return { ok: false, message: "Enter a valid email address." };
  }

  const { email, source } = parsed.data;
  try {
    await db
      .insert(mailingList)
      .values({ email, source })
      .onConflictDoUpdate({
        target: mailingList.email,
        set: { unsubscribedAt: null, updatedAt: new Date() },
      });
    return { ok: true, message: "You're on the list. Look out for the haat journal." };
  } catch {
    return { ok: false, message: "Something went wrong. Try again in a moment." };
  }
}
