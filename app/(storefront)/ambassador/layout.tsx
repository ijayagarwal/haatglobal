import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { StudioNav } from "@/components/ambassadors/StudioNav";
import { getAmbassadorForUser } from "@/lib/ambassadors/queries";
import { requireUser } from "@/lib/auth/session";
import { t } from "@/lib/i18n/t";

export const metadata: Metadata = {
  title: "Ambassador studio",
  robots: { index: false, follow: false },
};

/**
 * /ambassador/* — the ambassador's studio. Signed-in only; someone who
 * hasn't applied is sent to the programme page. Pending, paused and
 * rejected ambassadors see a status banner; the earning tools only work
 * for active ones (every action re-checks on the server).
 */
export default async function AmbassadorStudioLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireUser("/ambassador");
  const ambassador = await getAmbassadorForUser(profile.id);
  if (!ambassador) redirect("/ambassadors");

  return (
    <div className="mx-auto max-w-[1080px] px-6 py-10 md:px-8 md:py-14">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-label text-stone mb-2 uppercase tracking-[2px]">
            {t("ambassadors.kicker")}
          </p>
          <h1 className="font-serif text-h1 text-ink leading-tight">{ambassador.displayName}</h1>
        </div>
        <p className="text-caption text-stone">
          Your code <span className="text-ink font-mono font-medium">{ambassador.code}</span>
        </p>
      </header>

      {ambassador.status === "pending" && (
        <StatusBanner tone="amber" title={t("ambassadors.statusPending")}>
          {t("ambassadors.statusPendingBody")}
        </StatusBanner>
      )}
      {ambassador.status === "rejected" && (
        <StatusBanner tone="stone" title={t("ambassadors.statusRejected")}>
          {ambassador.messageToAmbassador ??
            "Thank you for applying. Our team will be in touch if anything changes."}
        </StatusBanner>
      )}
      {ambassador.status === "paused" && (
        <StatusBanner tone="amber" title={t("ambassadors.statusPaused")}>
          {ambassador.messageToAmbassador ?? t("ambassadors.statusPausedBody")}
        </StatusBanner>
      )}

      <StudioNav />
      <main className="min-w-0">{children}</main>
    </div>
  );
}

function StatusBanner({
  tone,
  title,
  children,
}: {
  tone: "amber" | "stone";
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`mb-6 rounded-card border p-5 ${
        tone === "amber" ? "border-amber bg-amber-l" : "border-mist bg-bone-d"
      }`}
    >
      <p className="font-serif text-h4 text-ink">{title}</p>
      <p className="text-body-sm text-ink/80 mt-1 max-w-prose">{children}</p>
    </div>
  );
}
