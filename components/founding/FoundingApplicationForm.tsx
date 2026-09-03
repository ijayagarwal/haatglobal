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

import { CheckCircle, WarningCircle } from "@phosphor-icons/react/dist/ssr";
import { useActionState, useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { type FoundingApplicationState, submitFoundingApplication } from "@/lib/founding/actions";
import { LIMITS, PHONE_MAX_LENGTH } from "@/lib/founding/limits";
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

/**
 * Textarea that states its own limits and counts as you type.
 *
 * The counter reads from the same LIMITS object the validator does, so it can
 * never promise room the server will refuse. Below the minimum it says how
 * many more characters are needed rather than just going red — "40 characters
 * minimum" answered before submitting beats a rejection afterwards.
 */
function CountedTextarea({
  id,
  name,
  rows,
  min,
  max,
}: {
  id: string;
  name: string;
  rows: number;
  min?: number;
  max: number;
}) {
  const [value, setValue] = useState("");
  const countId = useId();
  const length = value.trim().length;
  const short = min !== undefined && length > 0 && length < min;
  const nearLimit = length > max * 0.9;

  return (
    <div>
      <textarea
        id={id}
        name={name}
        rows={rows}
        maxLength={max}
        aria-describedby={countId}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className={TEXTAREA_CLASS}
      />
      <p
        id={countId}
        className={`text-caption mt-1 ${short || nearLimit ? "text-madder" : "text-stone"}`}
      >
        {short
          ? `${min - length} more character${min - length === 1 ? "" : "s"} needed`
          : `${length} / ${max}${min !== undefined && length === 0 ? ` · ${min} minimum` : ""}`}
      </p>
    </div>
  );
}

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

  // Named, linked list of what failed. The form is long enough that an error
  // twenty fields above the submit button is invisible, and a generic "check
  // your answers" is how someone willing to fill this in gives up on it.
  const errorFields = Object.entries(state.fieldErrors ?? {});

  return (
    <form action={action} className="flex flex-col gap-10" noValidate>
      {errorFields.length > 0 && (
        <div role="alert" className="border-madder/40 bg-madder-l rounded-card border p-5">
          <p className="text-body text-ink flex items-center gap-2 font-medium">
            <WarningCircle size={18} weight="fill" className="text-madder" aria-hidden />
            {errorFields.length === 1
              ? "One answer needs another look."
              : `${errorFields.length} answers need another look.`}
          </p>
          <ul className="mt-3 flex flex-col gap-1.5">
            {errorFields.map(([field, message]) => (
              <li key={field} className="text-body-sm text-ink">
                <a href={`#${field}`} className="underline underline-offset-4">
                  {message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Fieldset legend="You" hint="So we know who we're talking to.">
        <Field
          label="Your name"
          name="fullName"
          error={state.fieldErrors?.fullName}
          required
          hint="As you'd like us to address you."
        >
          <Input
            id="fullName"
            name="fullName"
            variant="boxed"
            autoComplete="name"
            maxLength={LIMITS.fullName.max}
          />
        </Field>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field
            label="Email"
            name="email"
            error={state.fieldErrors?.email}
            required
            hint="Where our reply goes. Check it twice."
          >
            <Input
              id="email"
              name="email"
              type="email"
              variant="boxed"
              autoComplete="email"
              maxLength={LIMITS.email.max}
              placeholder="you@example.com"
            />
          </Field>
          <Field
            label="Mobile"
            name="phone"
            error={state.fieldErrors?.phone}
            required
            hint="Indian mobile, 10 digits starting 6, 7, 8 or 9. +91 optional."
          >
            <Input
              id="phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              variant="boxed"
              autoComplete="tel"
              placeholder="10-digit mobile"
              maxLength={PHONE_MAX_LENGTH}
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
          hint="Your workshop, brand, or your own name if you trade under it."
        >
          <Input
            id="brandName"
            name="brandName"
            variant="boxed"
            maxLength={LIMITS.brandName.max}
            placeholder="The name buyers will see"
          />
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
          <Field
            label="City or town"
            name="city"
            error={state.fieldErrors?.city}
            required
            hint="Where the work is made."
          >
            <Input id="city" name="city" variant="boxed" maxLength={LIMITS.city.max} />
          </Field>
          <Field label="State" name="state" error={state.fieldErrors?.state} required>
            <Input id="state" name="state" variant="boxed" maxLength={LIMITS.state.max} />
          </Field>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Years making this" name="yearsMaking" optional hint="A whole number.">
            <Input
              id="yearsMaking"
              name="yearsMaking"
              type="number"
              inputMode="numeric"
              min={LIMITS.yearsMaking.min}
              max={LIMITS.yearsMaking.max}
              variant="boxed"
              placeholder="e.g. 12"
            />
          </Field>
          <Field label="People in your workshop" name="teamSize" optional hint="Including you.">
            <Input
              id="teamSize"
              name="teamSize"
              type="number"
              inputMode="numeric"
              min={LIMITS.teamSize.min}
              max={LIMITS.teamSize.max}
              variant="boxed"
              placeholder="e.g. 4"
            />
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
          <Field label="Website" name="website" optional hint="No https:// needed.">
            <Input
              id="website"
              name="website"
              variant="boxed"
              placeholder="yourbrand.in"
              maxLength={LIMITS.website.max}
            />
          </Field>
          <Field label="Instagram" name="instagram" optional hint="Handle or full link — either.">
            <Input
              id="instagram"
              name="instagram"
              variant="boxed"
              placeholder="@yourbrand"
              maxLength={LIMITS.instagram.max}
            />
          </Field>
        </div>
        <Field label="Anywhere else you sell" name="otherPlatforms" optional>
          <Input
            id="otherPlatforms"
            name="otherPlatforms"
            variant="boxed"
            placeholder="Amazon, a shop in town, exhibitions…"
            maxLength={LIMITS.otherPlatforms.max}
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
          <CountedTextarea
            id="productStory"
            name="productStory"
            rows={6}
            min={LIMITS.productStory.min}
            max={LIMITS.productStory.max}
          />
        </Field>

        <Field
          label="Why haat?"
          name="whyHaat"
          optional
          hint="What you're hoping this changes for you."
        >
          <CountedTextarea id="whyHaat" name="whyHaat" rows={3} max={LIMITS.whyHaat.max} />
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

      {/* Honeypot.
          The previous version of this was named "companyWebsiteUrl" and
          carried a <label>Company website</label> — which is precisely what
          Chrome's address autofill matches on, and Chrome ignores
          autocomplete="off" for organisation-shaped fields. Browsers filled
          it, the server treated that as a bot, and real applications were
          silently discarded.
          So: no label, a name with no semantic meaning for any autofill
          heuristic to latch onto, and the whole thing behind display:none.
          A filled value is now only a flag for the reviewer — never a
          rejection — so even if a browser still manages it, nobody is lost. */}
      <div style={{ display: "none" }} aria-hidden>
        <input
          id="botField"
          name="botField"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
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
    // scroll-mt keeps the field clear of the sticky header when the error
    // summary jumps to it.
    <div id={name} className="scroll-mt-24">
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
