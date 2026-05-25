/**
 * /tokens — design token showcase
 *
 * Internal-only route for visually verifying tokens against Design System v2
 * §05 (colour) and §06 (typography). Will be gated by env flag in production
 * (P6.C001 admin gating). For now it's open at /tokens.
 */

import { palette } from "@/tokens/colors";
import { duration, easing } from "@/tokens/motion";
import { radius } from "@/tokens/radius";
import { typeScale } from "@/tokens/typography";

export const metadata = {
  title: "Design tokens",
  robots: { index: false, follow: false },
};

// ---------------------------------------------------------------------------
// Colour swatch
// ---------------------------------------------------------------------------

function Swatch({
  name,
  hex,
  textColor = "var(--color-ink)",
  note,
  reserved,
}: {
  name: string;
  hex: string;
  textColor?: string;
  note?: string;
  reserved?: boolean;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex h-24 items-end justify-between rounded-card border border-mist px-4 pb-3"
        style={{ backgroundColor: hex, color: textColor }}
      >
        <span className="font-mono text-caption">{hex}</span>
        {reserved && (
          <span className="font-mono text-[10px] uppercase tracking-[2px]">reserved</span>
        )}
      </div>
      <div>
        <p className="text-body-sm font-medium">{name}</p>
        {note && <p className="text-caption text-stone mt-0.5">{note}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Type sample
// ---------------------------------------------------------------------------

function TypeSample({
  name,
  spec,
  sample,
}: {
  name: string;
  spec: (typeof typeScale)[keyof typeof typeScale];
  sample: string;
}) {
  const familyVar =
    spec.family === "fraunces"
      ? "var(--font-fraunces)"
      : spec.family === "mono"
        ? "var(--font-mono)"
        : "var(--font-inter)";
  return (
    <div className="border-mist grid grid-cols-1 gap-4 border-b py-6 md:grid-cols-[180px_1fr]">
      <div>
        <p className="text-label text-stone uppercase">{name}</p>
        <p className="text-caption text-stone mt-1 font-mono">
          {spec.family} · {spec.size} · {spec.weight} · {String(spec.lineHeight)}
          {"tracking" in spec && spec.tracking !== "0" ? ` · ${spec.tracking}` : ""}
        </p>
      </div>
      <p
        style={{
          fontFamily: familyVar,
          fontSize: spec.size,
          fontWeight: spec.weight,
          lineHeight: spec.lineHeight,
          letterSpacing: spec.tracking,
          textTransform:
            "transform" in spec && spec.transform === "uppercase" ? "uppercase" : undefined,
        }}
      >
        {sample}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Section heading
// ---------------------------------------------------------------------------

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-label text-stone bg-bone-d border-mist mb-4 inline-block rounded-pill border px-3 py-1.5 uppercase">
      {children}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function TokensPage() {
  return (
    <main className="bg-bone text-ink min-h-screen">
      <div className="mx-auto max-w-[1080px] px-6 py-24 md:px-16">
        {/* ---- Cover ---- */}
        <header className="border-mist mb-24 border-b pb-12">
          <p className="font-serif mb-4 text-h3">
            <span className="text-madder">haat</span> / design tokens
          </p>
          <h1 className="font-serif text-h1 leading-[1.1] tracking-[-1px]">
            The full token vocabulary, rendered.
          </h1>
          <p className="text-body-lg text-stone mt-6 max-w-prose">
            Visual reference for everything in <code className="font-mono">tokens/*.ts</code> and{" "}
            <code className="font-mono">app/globals.css</code>. Compare to Design System v2 §05–§06
            to catch drift. Internal route — noindex.
          </p>
        </header>

        {/* ---- Colours ---- */}
        <section className="mb-24">
          <SectionLabel>01 — Colour</SectionLabel>
          <h2 className="font-serif text-h2 mb-2">Palette</h2>
          <p className="text-body text-stone mb-12 max-w-prose">
            Bone is the canvas (80% of every page). Ink does most of the talking. Madder is a guest,
            never a host. Brass belongs only to GI Tag stamps.
          </p>

          <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">
            Neutrals · the canvas
          </h3>
          <div className="mb-12 grid grid-cols-2 gap-6 md:grid-cols-4">
            <Swatch name="bone" hex={palette.bone} note="default page background" />
            <Swatch name="bone-d" hex={palette.boneDark} note="banners, striped sections" />
            <Swatch name="paper" hex={palette.paper} note="cards, modals" />
            <Swatch name="mist" hex={palette.mist} note="borders, dividers" />
            <Swatch
              name="stone"
              hex={palette.stone}
              textColor="white"
              note="secondary text, captions"
            />
            <Swatch name="ink" hex={palette.ink} textColor="white" note="primary text, wordmark" />
            <Swatch name="ink-soft" hex={palette.inkSoft} textColor="white" note="long-form body" />
          </div>

          <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">
            Brand depth
          </h3>
          <div className="mb-12 grid grid-cols-2 gap-6 md:grid-cols-3">
            <Swatch name="indigo" hex={palette.indigo} textColor="white" note="B2B primary CTA" />
            <Swatch
              name="indigo-d"
              hex={palette.indigoDark}
              textColor="white"
              note="indigo hover/pressed"
            />
            <Swatch name="indigo-l" hex={palette.indigoLight} note="tinted emphasis blocks" />
          </div>

          <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">
            Warm accents · sparing
          </h3>
          <div className="mb-12 grid grid-cols-2 gap-6 md:grid-cols-4">
            <Swatch
              name="madder"
              hex={palette.madder}
              textColor="white"
              note="editorial accent only"
            />
            <Swatch name="madder-l" hex={palette.madderLight} note="callouts, focus tint" />
            <Swatch name="clay" hex={palette.clay} textColor="white" note="softer warm cousin" />
            <Swatch name="clay-l" hex={palette.clayLight} note="category hero tints" />
          </div>

          <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">
            Reserved · GI Tag only
          </h3>
          <div className="mb-12 grid grid-cols-2 gap-6 md:grid-cols-3">
            <Swatch
              name="brass"
              hex={palette.brass}
              textColor="white"
              reserved
              note="GI Tag border + text"
            />
            <Swatch name="brass-l" hex={palette.brassLight} reserved note="GI Tag fill" />
            <div className="flex flex-col justify-center">
              <p className="text-caption text-stone">
                Never reuse brass anywhere else. Dilution destroys trust.
              </p>
            </div>
          </div>

          <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">
            Functional · minimal use
          </h3>
          <div className="grid grid-cols-2 gap-6 md:grid-cols-3">
            <Swatch name="sage" hex={palette.sage} textColor="white" note="verified · success" />
            <Swatch
              name="amber"
              hex={palette.amber}
              textColor="white"
              note="warning (restrained)"
            />
            <Swatch name="brick" hex={palette.brick} textColor="white" note="error (rare)" />
            <Swatch name="sage-l" hex={palette.sageLight} note="success backgrounds" />
            <Swatch name="amber-l" hex={palette.amberLight} note="warning backgrounds" />
            <Swatch name="brick-l" hex={palette.brickLight} note="error backgrounds" />
          </div>
        </section>

        {/* ---- Typography ---- */}
        <section className="mb-24">
          <SectionLabel>02 — Typography</SectionLabel>
          <h2 className="font-serif text-h2 mb-2">Type scale</h2>
          <p className="text-body text-stone mb-12 max-w-prose">
            Two open-source families: Fraunces (variable serif) for editorial, prices, headlines.
            Inter for body and UI. JetBrains Mono for code and IDs.
          </p>
          <TypeSample name="hero" spec={typeScale.hero} sample="Stories woven by hand." />
          <TypeSample name="h1" spec={typeScale.h1} sample="India's marketplace, to the world." />
          <TypeSample name="h2" spec={typeScale.h2} sample="A premium global marketplace." />
          <TypeSample
            name="h3"
            spec={typeScale.h3}
            sample="Meet Priya Devi, papier-mâché painter."
          />
          <TypeSample name="h4" spec={typeScale.h4} sample="Recent orders" />
          <TypeSample
            name="bodyLg"
            spec={typeScale.bodyLg}
            sample="Each piece carries my hands, my colour, my patience — three generations of craft in every brushstroke."
          />
          <TypeSample
            name="body"
            spec={typeScale.body}
            sample="The default body size. Used everywhere prose lives — descriptions, instructions, microcopy."
          />
          <TypeSample
            name="bodySm"
            spec={typeScale.bodySm}
            sample="Smaller body text for tables, helper text, and dense surfaces."
          />
          <TypeSample
            name="caption"
            spec={typeScale.caption}
            sample="Metadata, captions, and timestamps — quiet but readable."
          />
          <TypeSample name="label" spec={typeScale.label} sample="Section label" />
          <TypeSample name="priceDisplay" spec={typeScale.priceDisplay} sample="$84.00" />
          <TypeSample name="mono" spec={typeScale.mono} sample="HAT-2026-000423 · HSN 9602.00" />
        </section>

        {/* ---- Radius ---- */}
        <section className="mb-24">
          <SectionLabel>03 — Radius</SectionLabel>
          <h2 className="font-serif text-h2 mb-2">Border radius</h2>
          <p className="text-body text-stone mb-12 max-w-prose">
            We use roundness sparingly. Sharp edges keep haat's editorial feel.
          </p>
          <div className="grid grid-cols-2 gap-6 md:grid-cols-3">
            {Object.entries(radius).map(([key, value]) => (
              <div key={key} className="flex flex-col items-center gap-3">
                <div
                  className="border-mist bg-paper flex h-24 w-24 items-center justify-center border"
                  style={{ borderRadius: value }}
                >
                  <span className="font-mono text-caption">{value}</span>
                </div>
                <p className="text-body-sm font-medium">{key}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ---- Motion ---- */}
        <section className="mb-24">
          <SectionLabel>04 — Motion</SectionLabel>
          <h2 className="font-serif text-h2 mb-2">Durations & easings</h2>
          <p className="text-body text-stone mb-12 max-w-prose">
            Hover the swatches below to feel the haat signature easing —
            <code className="font-mono mx-1">cubic-bezier(0.16, 1, 0.3, 1)</code>. Slow, considered,
            never bouncy.
          </p>

          <div className="mb-12">
            <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">
              Durations
            </h3>
            <div className="border-mist bg-paper grid grid-cols-1 divide-y divide-mist rounded-card border md:grid-cols-2 md:divide-x md:divide-y-0">
              {Object.entries(duration).map(([key, value]) => (
                <div key={key} className="flex items-baseline justify-between p-4">
                  <span className="text-body-sm font-medium">{key}</span>
                  <span className="font-mono text-caption text-stone">{value}</span>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="font-serif text-h4 text-stone mb-4 uppercase tracking-[2px]">Easings</h3>
            <div className="border-mist bg-paper divide-mist divide-y rounded-card border">
              {Object.entries(easing).map(([key, value]) => (
                <div key={key} className="flex items-baseline justify-between p-4">
                  <span className="text-body-sm font-medium">{key}</span>
                  <span className="font-mono text-caption text-stone">{value}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ---- Combined sample ---- */}
        <section>
          <SectionLabel>05 — In context</SectionLabel>
          <h2 className="font-serif text-h2 mb-2">Tokens in concert</h2>
          <p className="text-body text-stone mb-12 max-w-prose">
            A quick mock to verify everything renders together correctly.
          </p>

          <div className="bg-paper border-mist rounded-card border p-8">
            <div className="mb-4 flex items-baseline gap-3">
              <span className="text-label text-stone uppercase">Priya Devi · Srinagar</span>
              <span className="border-sage bg-sage-l text-sage rounded-pill border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.3px]">
                ✓ haat verified
              </span>
            </div>
            <h3 className="font-serif text-h3 mb-3">
              Hand-painted papier-mâché ornament — Chinar Leaf
            </h3>
            <div className="mb-4 flex items-center gap-3">
              <span className="border-brass bg-brass-l text-brass rounded-xs border-[1.5px] px-3 py-1 text-[11px] font-semibold uppercase tracking-[1.5px]">
                ◆ GI certified
              </span>
              <span className="border-mist bg-paper text-stone rounded-pill border px-3 py-1 text-[12px]">
                Export ready · <span className="text-sage font-semibold">88/100</span>
              </span>
            </div>
            <p className="font-serif text-[44px] font-medium leading-none tracking-[-1px]">
              $32.00
            </p>
            <p className="bg-sage-l text-sage mt-3 inline-block rounded-pill px-3 py-1 text-[11px] font-semibold tracking-[0.5px]">
              ✓ Shipping &amp; duties included — no surprises
            </p>
            <button
              type="button"
              className="bg-ink text-paper rounded-button mt-6 block w-full py-3.5 text-[15px] font-medium transition-colors hover:bg-ink-soft"
            >
              Bring this home
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}
