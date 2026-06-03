"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { type DeflectActionResult, deflectQuestion } from "@/lib/help/deflect-action";
import { type CreateTicketState, createTicket } from "@/lib/help/ticket-actions";

/**
 * ContactForm — Plan P5.C082-083.
 *
 * Two-stage UX:
 *   1. User types a subject + body, hits "Check the library first".
 *      The client component calls deflectQuestion server action.
 *      If we get a short AI answer + ≥1 article suggestion, render
 *      them. The user can mark "this answered it" + we drop the
 *      ticket creation.
 *   2. Otherwise (or after the user clicks "Submit anyway"), the
 *      real createTicket action runs.
 */
export function ContactForm({
  defaultEmail,
  defaultName,
  defaultBody,
}: {
  defaultEmail: string;
  defaultName: string;
  defaultBody: string;
}) {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState(defaultBody);
  const [deflect, setDeflect] = useState<DeflectActionResult | null>(null);
  const [isDeflecting, startDeflect] = useTransition();
  const [state, action, pending] = useActionState<CreateTicketState | undefined, FormData>(
    createTicket,
    undefined,
  );

  function runDeflect() {
    startDeflect(async () => {
      const result = await deflectQuestion(`${subject}\n${body}`);
      setDeflect(result);
    });
  }

  // After success, replace the form with a confirmation panel.
  if (state?.ok && state.ticketId) {
    return (
      <div className="border-mist bg-paper rounded-card border p-8 text-center">
        <p className="font-serif text-h3 mb-2">Ticket open.</p>
        <p className="text-body text-stone">
          We'll write back to{" "}
          <span className="text-ink font-medium">{defaultEmail || "your inbox"}</span> within a
          business day. Reference: {state.ticketId.slice(0, 8).toUpperCase()}.
        </p>
        <Link
          href="/help"
          className="text-body-sm text-ink mt-4 inline-block underline-offset-4 hover:underline"
        >
          ← Back to help
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Your email
          </span>
          <input
            type="email"
            name="email"
            required
            defaultValue={defaultEmail}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
        <label className="block">
          <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
            Your name <span className="text-stone/60 normal-case">(optional)</span>
          </span>
          <input
            type="text"
            name="name"
            maxLength={120}
            defaultValue={defaultName}
            className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
          />
        </label>
      </div>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">Subject</span>
        <input
          type="text"
          name="subject"
          required
          minLength={4}
          maxLength={200}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="e.g. Order HAT-2026-001234 stuck in customs"
          className="border-mist bg-paper focus:border-ink text-body w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      <label className="block">
        <span className="text-label text-stone mb-1 block uppercase tracking-[1.5px]">
          What's going on?
        </span>
        <textarea
          name="body"
          required
          minLength={20}
          maxLength={8_000}
          rows={6}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="As much detail as you can. Order numbers + product names help us help you faster."
          className="border-mist bg-paper focus:border-ink text-body-sm w-full rounded-card border px-3 py-2 outline-none"
        />
      </label>

      {deflect && deflect.ok && (deflect.answer || deflect.suggestions.length > 0) && (
        <div className="border-sage bg-sage/5 rounded-card border p-5">
          <p className="text-label text-sage mb-2 uppercase tracking-[1.5px]">
            From the help library
          </p>
          {deflect.answer && (
            <p className="text-body text-ink mb-3 whitespace-pre-line leading-relaxed">
              {deflect.answer}
            </p>
          )}
          {deflect.suggestions.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {deflect.suggestions.map((s) => (
                <li key={s.slug}>
                  <Link
                    href={`/help/${s.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-body-sm text-indigo underline-offset-2 hover:underline"
                  >
                    {s.title} →
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="text-caption text-stone mt-4">
            If this didn't answer it, submit the ticket below — a person will pick it up.
          </p>
        </div>
      )}

      {deflect && deflect.ok && !deflect.answer && deflect.suggestions.length === 0 && (
        <p className="text-body-sm text-stone">
          Nothing in the library matched. The ticket goes straight to the team — submit below.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {!deflect && (
          <button
            type="button"
            onClick={runDeflect}
            disabled={isDeflecting || subject.length < 4 || body.length < 20}
            className="border-ink text-ink text-body-sm hover:bg-ink hover:text-paper disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center justify-center rounded-card border px-4 py-2 font-medium transition-colors"
          >
            {isDeflecting ? "Checking…" : "Check the library first"}
          </button>
        )}
        <button
          type="submit"
          disabled={pending}
          className="bg-ink text-paper text-body-sm hover:bg-ink/90 disabled:opacity-50 inline-flex items-center justify-center rounded-card px-6 py-3 font-medium transition-colors"
        >
          {pending ? "Submitting…" : "Submit ticket"}
        </button>
      </div>

      {state?.message && !state.ok && (
        <p className="text-madder text-body-sm" role="alert">
          {state.message}
        </p>
      )}
    </form>
  );
}
