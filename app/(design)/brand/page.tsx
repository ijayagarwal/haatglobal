/**
 * /brand — brand atoms showcase
 *
 * Internal route exercising the Wordmark in every variant + the Footer in
 * context. Used by P1.C015 checkpoint verification and as a living reference
 * for designers.
 */

import { Wordmark } from "@/components/brand/Wordmark";
import { Footer } from "@/components/shared/Footer";

export const metadata = {
  title: "Brand atoms",
  robots: { index: false, follow: false },
};

function Pane({
  label,
  bg,
  children,
}: {
  label: string;
  bg: "bone" | "paper" | "ink";
  children: React.ReactNode;
}) {
  const bgClass = bg === "ink" ? "bg-ink" : bg === "paper" ? "bg-paper" : "bg-bone";
  const labelColor = bg === "ink" ? "text-bone" : "text-stone";
  return (
    <div className="border-mist rounded-card overflow-hidden border">
      <div className={`${bgClass} flex h-48 items-center justify-center px-6`}>{children}</div>
      <div className="bg-paper border-mist border-t px-4 py-2">
        <span
          className={`text-label uppercase ${labelColor === "text-bone" ? "text-stone" : labelColor}`}
        >
          {label}
        </span>
      </div>
    </div>
  );
}

export default function BrandPage() {
  return (
    <>
      <main className="bg-bone text-ink min-h-screen">
        <div className="mx-auto max-w-[1080px] px-6 py-24 md:px-16">
          <header className="border-mist mb-16 border-b pb-12">
            <p className="font-serif text-h3 mb-4">
              <span className="text-madder">haat</span> / brand atoms
            </p>
            <h1 className="font-serif text-h1 leading-[1.1] tracking-[-1px]">
              The mark, in every form.
            </h1>
            <p className="text-body-lg text-stone mt-6 max-w-prose">
              Design System v2 §04. Three wordmark variants on bone, paper, and ink. Below: the
              footer in context.
            </p>
          </header>

          {/* Full variant */}
          <section className="mb-16">
            <h2 className="font-serif text-h2 mb-8">Full wordmark</h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <Pane label="ink on bone — primary" bg="bone">
                <Wordmark variant="full" size={88} />
              </Pane>
              <Pane label="ink on paper" bg="paper">
                <Wordmark variant="full" size={88} />
              </Pane>
              <Pane label="bone on ink — inverse" bg="ink">
                <Wordmark variant="full" size={88} tone="inverse" />
              </Pane>
            </div>

            <h3 className="font-serif text-h4 text-stone mb-6 mt-12 uppercase tracking-[2px]">
              Size variants
            </h3>
            <div className="border-mist bg-paper rounded-card border p-12">
              <div className="flex flex-col items-start gap-8">
                <Wordmark variant="full" size={140} />
                <Wordmark variant="full" size={88} />
                <Wordmark variant="full" size={56} />
                <Wordmark variant="full" size={32} />
                <Wordmark variant="full" size={18} />
                <p className="text-caption text-stone">
                  Minimum size 18px on screen. Below that, prefer the dot mark.
                </p>
              </div>
            </div>
          </section>

          {/* Compact variant */}
          <section className="mb-16">
            <h2 className="font-serif text-h2 mb-8">Compact mark</h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <Pane label="compact · no accent" bg="paper">
                <Wordmark variant="compact" size={96} />
              </Pane>
              <Pane label="compact · madder dot" bg="paper">
                <Wordmark variant="compact" size={96} accent />
              </Pane>
              <Pane label="inverse on ink" bg="ink">
                <Wordmark variant="compact" size={96} tone="inverse" accent />
              </Pane>
            </div>
          </section>

          {/* Dot mark */}
          <section className="mb-16">
            <h2 className="font-serif text-h2 mb-8">Dot mark</h2>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-4">
              <Pane label="64px" bg="paper">
                <Wordmark variant="dot" size={64} />
              </Pane>
              <Pane label="48px" bg="paper">
                <Wordmark variant="dot" size={48} />
              </Pane>
              <Pane label="32px" bg="bone">
                <Wordmark variant="dot" size={32} />
              </Pane>
              <Pane label="16px favicon" bg="paper">
                <Wordmark variant="dot" size={16} />
              </Pane>
            </div>
            <p className="text-body-sm text-stone mt-6">
              Smallest contexts. Used as the manifest icon (public/icon.svg) and partner-presence
              markers.
            </p>
          </section>

          {/* Rules */}
          <section className="mb-16">
            <h2 className="font-serif text-h2 mb-8">Rules of use</h2>
            <ul className="text-body text-ink list-disc space-y-2 ps-6">
              <li>Always lowercase. Never &quot;Haat&quot; or &quot;HAAT&quot;.</li>
              <li>Always Fraunces, weight 300 (Light) or 400 (Regular).</li>
              <li>
                Always ink on bone, or bone on ink. <strong>No coloured wordmarks anywhere.</strong>
              </li>
              <li>Minimum clear space: 1× the cap-height around all sides.</li>
              <li>Minimum size: 18px on screen. Below that, prefer the dot mark.</li>
              <li>
                Never outline it, add a tagline lockup beneath, stretch, or place on a busy photo
                without a scrim.
              </li>
            </ul>
          </section>
        </div>
      </main>

      {/* Footer in context */}
      <Footer />
    </>
  );
}
