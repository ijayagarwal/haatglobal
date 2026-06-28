import { PencilSimple, Sparkle, UploadSimple } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { requireSeller } from "@/lib/auth/session";
import {
  chooseDetailedListingMethod,
  chooseQuickListingMethod,
} from "@/lib/seller/listing-actions";

export const metadata = { title: "Add a product" };

/**
 * Method choice — Spec §7.3.
 *
 * Two cards, Quick selected visually as the default. Each is its own
 * <form> so the chosen Server Action runs as a real navigation (which
 * is what we want — creating the draft + bouncing into the flow is a
 * single intentional step).
 */
export default async function NewListingPage() {
  await requireSeller("/seller/listings/new");
  return (
    <div className="max-w-3xl">
      <p className="text-label text-stone mb-2 uppercase tracking-[2px]">New product</p>
      <h1 className="font-serif text-h1 mb-3">How would you like to add it?</h1>
      <p className="text-body text-stone mb-10">
        The AI Listing Creator turns a few photos and a sentence into an export-ready listing. It's
        the fastest route. If you'd rather write everything yourself, the detailed editor is always
        one click away.
      </p>

      <div className="grid gap-5 md:grid-cols-2">
        <MethodCard
          recommended
          icon={<Sparkle size={28} weight="light" />}
          title="Quick — AI-assisted"
          body="Upload photos, type a sentence, pick a category. Our AI writes the title, description, HS code, and price band. Review and publish."
          actionLabel="Use the AI Listing Creator"
          action={chooseQuickListingMethod}
        />
        <MethodCard
          icon={<PencilSimple size={28} weight="light" />}
          title="Detailed — manual"
          body="Fill every field yourself. Better when you have very specific copy in mind or want full control from the start."
          actionLabel="Open the manual editor"
          action={chooseDetailedListingMethod}
        />
      </div>

      {/* Bulk — power-user path for sellers bringing a whole catalogue. A
          plain link (no draft is created until rows are imported). */}
      <Link
        href="/seller/listings/bulk"
        className="border-mist hover:border-stone bg-paper rounded-card mt-5 flex items-start gap-4 border p-6 transition-colors"
      >
        <span className="text-ink mt-0.5">
          <UploadSimple size={28} weight="light" />
        </span>
        <span className="min-w-0">
          <span className="font-serif text-h3 text-ink block">Bulk upload — CSV</span>
          <span className="text-body-sm text-stone mt-1 block leading-relaxed">
            Have many products? Upload a spreadsheet to create draft listings in one go, then add
            photos and publish each. Up to 200 products per file.
          </span>
        </span>
      </Link>

      <p className="text-caption text-stone mt-8">
        <Link href="/seller/listings" className="underline-offset-4 hover:underline">
          ← Back to listings
        </Link>
      </p>
    </div>
  );
}

function MethodCard({
  recommended,
  icon,
  title,
  body,
  actionLabel,
  action,
}: {
  recommended?: boolean;
  icon: React.ReactNode;
  title: string;
  body: string;
  actionLabel: string;
  action: () => Promise<void>;
}) {
  return (
    <form
      action={action}
      className={`bg-paper rounded-card flex flex-col gap-4 border p-6 ${
        recommended ? "border-ink" : "border-mist"
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-ink">{icon}</span>
        {recommended && (
          <span className="text-caption text-stone uppercase tracking-[1.5px]">Recommended</span>
        )}
      </div>
      <h2 className="font-serif text-h3 text-ink">{title}</h2>
      <p className="text-body-sm text-stone leading-relaxed flex-1">{body}</p>
      <Button type="submit" variant={recommended ? "primary-ink" : "secondary"} size="md">
        {actionLabel}
      </Button>
    </form>
  );
}
