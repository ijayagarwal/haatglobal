"use client";

/**
 * The First Hundred — application form.
 *
 * Written to be answerable from a phone in a workshop: one column, large tap
 * targets, no file uploads, and every optional field visibly marked optional
 * so nobody stalls on a question they can skip.
 *
 * The three questions that decide most applications — what you make, how much
 * of it, and whether you can post a sample — are asked plainly and early
 * enough that an applicant who is not a fit works that out themselves rather
 * than spending fifteen minutes finding out from us.
 */

import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type FoundingApplicationState, submitFoundingApplication } from "@/lib/founding/actions";
import {
  APPLICANT_KINDS,
  EXPORT_EXPERIENCE,
  PRODUCTION_BANDS,
  REFERRAL_SOURCES,
  REVENUE_BANDS,
} from "@/lib/founding/schema";

const initial: FoundingApplicationState = { ok: false };

const SELECT_CLASS =
  "border-mist bg-paper focus:border-ink text-ink h-12 w-full rounded-input border px-3 text-[15px] outline-none transition-colors";

const TEXTAREA_CLASS =
  "border-mist bg-paper focus:border-ink text-ink w-full rounded-input border px-3 py-2.5 text-[15px] outline-none transition-colors";

export function FoundingApplicationForm({
  categories,
}: {
  categories: Array<{ slug: string; name: string }>;
}) {
  const [state, action, pending] = useActionState(submitFoundingApplication, initial);

  if (state.ok) {
    return (
      <div className="border-sage/40 bg-sage-l rounded-card border p-8 text-center">
        <CheckCircle size={40} weight="light" className="text-sage mx-auto mb-4" aria-hidden />
        <h3 className="font-serif text-h3 text-ink mb-3">That's with us.</h3>
        <p className="text-body text-stone mx-auto max-w-md leading-relaxed">
          A person will read it — not a filter. If your work is a fit you'll hear from us within two
          weeks, and if it isn't, you'll hear that too. Either way, you'll hear.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-10" noValidate>
      <Fieldset legend="You" hint="So we know who we're talking to.">
        <Field label="Your name" name="fullName" error={state.fieldErrors?.fullName} required>
          <Input id="fullName" name="fullName" variant="boxed" autoComplete="name" />
        </Field>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Email" name="email" error={state.fieldErrors?.email} required>
            <Input id="email" name="email" type="email" variant="boxed" autoComplete="email" />
          </Field>
          <Field label="Mobile" name="phone" error={state.fieldErrors?.phone} required>
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              variant="boxed"
              autoComplete="tel"
              placeholder="10-digit mobile"
            />
          </Field>
        </div>
      </Fieldset>

      <Fieldset legend="Your work" hint="What you make, and what you call it.">
        <Field
          label="Brand or workshop name"
          name="brandName"
          error={state.fieldErrors?.brandName}
          required
        >
          <Input id="brandName" name="brandName" variant="boxed" />
        </Field>

        <Field
          label="Which describes you best?"
          name="applicantKind"
          error={state.fieldErrors?.applicantKind}
          required
        >
          <div className="flex flex-col gap-2">
            {APPLICANT_KINDS.map((k) => (
              <label
                key={k.value}
                className="border-mist bg-paper hover:border-ink has-[:checked]:border-ink has-[:checked]:bg-bone-d flex cursor-pointer items-start gap-3 rounded-card border p-3.5 transition-colors"
              >
                <input
                  type="radio"
                  name="applicantKind"
                  value={k.value}
                  className="accent-ink mt-1 shrink-0"
                />
                <span className="min-w-0">
                  <span className="text-body-sm text-ink block font-medium">{k.label}</span>
                  <span className="text-caption text-stone block">{k.blurb}</span>
                </span>
              </label>
            ))}
          </div>
        </Field>

        <Field
          label="What do you make?"
          name="categoryPrimary"
          error={state.fieldErrors?.categoryPrimary}
          required
        >
          <select
            id="categoryPrimary"
            name="categoryPrimary"
            className={SELECT_CLASS}
            defaultValue=""
          >
            <option value="" disabled>
              Choose a craft
            </option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
            {/* An applicant whose craft we don't list yet is a signal about the
                taxonomy, not a person to turn away at the door. */}
            <option value="other">Something else</option>
          </select>
        </Field>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="City or town" name="city" error={state.fieldErrors?.city} required>
            <Input id="city" name="city" variant="boxed" />
          </Field>
          <Field label="State" name="state" error={state.fieldErrors?.state} required>
            <Input id="state" name="state" variant="boxed" />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Years making this" name="yearsMaking" optional>
            <Input
              id="yearsMaking"
              name="yearsMaking"
              type="number"
              min={0}
              max={200}
              variant="boxed"
            />
          </Field>
          <Field label="People in your workshop" name="teamSize" optional>
            <Input id="teamSize" name="teamSize" type="number" min={1} variant="boxed" />
          </Field>
        </div>
      </Fieldset>

      <Fieldset
        legend="Scale"
        hint="Rough is fine. We're looking for the shape of your operation, not an audit."
      >
        <Field
          label="Pieces you can make in a month"
          name="productionBand"
          error={state.fieldErrors?.productionBand}
          required
        >
          <select
            id="productionBand"
            name="productionBand"
            className={SELECT_CLASS}
            defaultValue=""
          >
            <option value="" disabled>
              Choose a range
            </option>
            {PRODUCTION_BANDS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Monthly sales today" name="revenueBand" optional>
          <select id="revenueBand" name="revenueBand" className={SELECT_CLASS} defaultValue="">
            <option value="">Rather not say</option>
            {REVENUE_BANDS.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Have you sold outside India?"
          name="exportExperience"
          error={state.fieldErrors?.exportExperience}
          required
        >
          <select
            id="exportExperience"
            name="exportExperience"
            className={SELECT_CLASS}
            defaultValue=""
          >
            <option value="" disabled>
              Choose one
            </option>
            {EXPORT_EXPERIENCE.map((e) => (
              <option key={e.value} value={e.value}>
                {e.label}
              </option>
            ))}
          </select>
        </Field>

        <fieldset className="border-0 p-0">
          <legend className="text-body-sm text-stone mb-2 font-medium">
            Tick anything you already have. Blank is completely fine — sorting this out is part of
            what we do.
          </legend>
          <div className="flex flex-col gap-2">
            <Check name="hasGst" label="GST registration" />
            <Check name="hasIec" label="IEC (Import Export Code)" />
            <Check name="canShipSamples" label="I could post a sample piece to you this month" />
          </div>
        </fieldset>
      </Fieldset>

      <Fieldset
        legend="Where you already are"
        hint="All optional. No website is not a mark against you."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Website" name="website" optional>
            <Input id="website" name="website" variant="boxed" placeholder="yourbrand.in" />
          </Field>
          <Field label="Instagram" name="instagram" optional>
            <Input id="instagram" name="instagram" variant="boxed" placeholder="@yourbrand" />
          </Field>
        </div>
        <Field label="Anywhere else you sell" name="otherPlatforms" optional>
          <Input
            id="otherPlatforms"
            name="otherPlatforms"
            variant="boxed"
            placeholder="Amazon, a shop in town, exhibitions…"
          />
        </Field>
      </Fieldset>

      <Fieldset legend="In your words" hint="This is the part we actually read.">
        <Field
          label="Tell us about what you make"
          name="productStory"
          error={state.fieldErrors?.productStory}
          required
          hint="What it is, how it's made, what makes it worth a buyer's while. Write it the way you'd tell a visitor to your workshop."
        >
          <textarea id="productStory" name="productStory" rows={6} className={TEXTAREA_CLASS} />
        </Field>

        <Field label="Why haat?" name="whyHaat" optional>
          <textarea id="whyHaat" name="whyHaat" rows={3} className={TEXTAREA_CLASS} />
        </Field>

        <Field label="How did you hear about this?" name="referralSource" optional>
          <select
            id="referralSource"
            name="referralSource"
            className={SELECT_CLASS}
            defaultValue=""
          >
            <option value="">Choose one</option>
            {REFERRAL_SOURCES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </Field>
      </Fieldset>

      {/* Honeypot. Hidden from sight and from screen readers, and skipped in
          the tab order — a human should never be able to reach it, so anything
          that fills it in is not one. */}
      <div aria-hidden className="absolute h-0 w-0 overflow-hidden opacity-0">
        <label htmlFor="companyWebsiteUrl">Company website</label>
        <input
          id="companyWebsiteUrl"
          name="companyWebsiteUrl"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {state.message && (
        <p role="alert" className="text-body-sm text-madder">
          {state.message}
        </p>
      )}

      <div>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Sending…" : "Send my application"}
        </Button>
        <p className="text-caption text-stone mt-3 max-w-md">
          No account needed. We'll only use these details to review your application and to reach
          you about it.
        </p>
      </div>
    </form>
  );
}

function Fieldset({
  legend,
  hint,
  children,
}: {
  legend: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset className="border-0 p-0">
      <legend className="mb-1">
        <span className="font-serif text-h3 text-ink">{legend}</span>
      </legend>
      {hint && <p className="text-body-sm text-stone mb-5 max-w-prose">{hint}</p>}
      <div className="flex flex-col gap-5">{children}</div>
    </fieldset>
  );
}

function Field({
  label,
  name,
  children,
  error,
  required,
  optional,
  hint,
}: {
  label: string;
  name: string;
  children: React.ReactNode;
  error?: string;
  required?: boolean;
  optional?: boolean;
  hint?: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <Label htmlFor={name} required={required}>
          {label}
        </Label>
        {optional && <span className="text-caption text-stone">Optional</span>}
      </div>
      {hint && <p className="text-caption text-stone mb-2 max-w-prose">{hint}</p>}
      {children}
      <FieldError message={error} />
    </div>
  );
}

function Check({ name, label }: { name: string; label: string }) {
  return (
    <label className="text-body-sm text-ink flex cursor-pointer items-center gap-2.5">
      <input type="checkbox" name={name} className="accent-ink h-4 w-4" />
      {label}
    </label>
  );
}
