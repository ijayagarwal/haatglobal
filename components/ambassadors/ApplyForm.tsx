"use client";

/**
 * Ambassador application form. Server-validated (lib/ambassadors/actions.ts);
 * field errors come back inline beside the field they belong to.
 */

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/Button";
import { FieldError } from "@/components/ui/FieldError";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Textarea } from "@/components/ui/Textarea";
import { type AmbassadorFormState, applyAsAmbassador } from "@/lib/ambassadors/actions";

const CHANNEL_LABELS: Record<string, string> = {
  instagram: "Instagram",
  youtube: "YouTube",
  whatsapp: "WhatsApp groups / broadcast",
  facebook: "Facebook",
  blog: "Blog / newsletter",
  store: "My own shop or boutique",
  community: "Community / associations",
  other: "Somewhere else",
};

const AUDIENCE_LABELS: Record<string, string> = {
  under_1k: "Under 1,000",
  "1k_10k": "1,000 – 10,000",
  "10k_100k": "10,000 – 100,000",
  "100k_plus": "100,000+",
};

export function ApplyForm({
  defaultName,
  defaultCountry,
  countries,
  labels,
}: {
  defaultName: string;
  defaultCountry: string;
  countries: Array<{ code: string; name: string }>;
  labels: {
    name: string;
    country: string;
    city: string;
    channels: string;
    audience: string;
    links: string;
    pitch: string;
    terms: string;
    submit: string;
  };
}) {
  const [state, action] = useActionState<AmbassadorFormState, FormData>(applyAsAmbassador, null);
  const err = state?.fieldErrors ?? {};

  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      {/* Honeypot — hidden from people, irresistible to bots. */}
      <div aria-hidden className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <Label htmlFor="displayName" required>
            {labels.name}
          </Label>
          <Input id="displayName" name="displayName" defaultValue={defaultName} maxLength={60} />
          <FieldError message={err.displayName} />
        </div>
        <div>
          <Label htmlFor="countryCode" required>
            {labels.country}
          </Label>
          <select
            id="countryCode"
            name="countryCode"
            defaultValue={defaultCountry}
            className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
          >
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
          <FieldError message={err.countryCode} />
        </div>
        <div>
          <Label htmlFor="city">{labels.city}</Label>
          <Input id="city" name="city" maxLength={80} />
        </div>
        <div>
          <Label htmlFor="audienceSize" required>
            {labels.audience}
          </Label>
          <select
            id="audienceSize"
            name="audienceSize"
            defaultValue=""
            className="border-mist bg-paper text-body text-ink h-11 w-full rounded-xs border px-3"
          >
            <option value="" disabled>
              Pick one…
            </option>
            {Object.entries(AUDIENCE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
          <FieldError message={err.audienceSize} />
        </div>
      </div>

      <fieldset>
        <legend className="text-label text-stone mb-2 uppercase tracking-[1.5px]">
          {labels.channels}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {Object.entries(CHANNEL_LABELS).map(([v, l]) => (
            <label key={v} className="text-body text-ink flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" name="channels" value={v} className="accent-ink h-4 w-4" />
              {l}
            </label>
          ))}
        </div>
        <FieldError message={err.channels} />
      </fieldset>

      <div>
        <Label htmlFor="profileLinks">{labels.links}</Label>
        <Textarea
          id="profileLinks"
          name="profileLinks"
          rows={2}
          maxLength={600}
          placeholder="instagram.com/…, your shop's website"
        />
      </div>

      <div>
        <Label htmlFor="pitch" required>
          {labels.pitch}
        </Label>
        <Textarea id="pitch" name="pitch" rows={5} maxLength={1500} />
        <FieldError message={err.pitch} />
      </div>

      <label className="text-body-sm text-ink flex cursor-pointer items-start gap-2.5">
        <input type="checkbox" name="terms" className="accent-ink mt-1 h-4 w-4" />
        <span>{labels.terms}</span>
      </label>
      <FieldError message={err.terms} />

      {state && !state.ok && state.message && (
        <p role="alert" className="text-brick text-body-sm">
          {state.message}
        </p>
      )}

      <SubmitApplication label={labels.submit} />
    </form>
  );
}

function SubmitApplication({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <div>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Sending…" : label}
      </Button>
    </div>
  );
}
