import Link from "next/link";
import { ShareLink } from "./ShareLink";

/**
 * Shown on a product page only to a signed-in, active ambassador: what one
 * sale through them earns, their personal link to this piece, and the way
 * into reselling it at their own price. Buyers never see this.
 */
export function AmbassadorProductPanel({
  productId,
  title,
  shareUrl,
  earnLabel,
}: {
  productId: string;
  title: string;
  shareUrl: string;
  earnLabel: string;
}) {
  return (
    <aside className="border-sage/40 bg-sage-l/40 rounded-card mt-6 border p-4">
      <p className="text-label text-sage uppercase tracking-[1.5px]">Ambassador</p>
      <p className="text-body text-ink mt-1">
        Share this piece — you earn <span className="font-medium">{earnLabel}</span> on every one
        sold through your link.
      </p>
      <div className="mt-3">
        <ShareLink url={shareUrl} text={`${title} — made in India, on haat:`} compact />
      </div>
      <Link
        href={`/ambassador/resell?product=${productId}`}
        className="text-caption text-ink mt-3 inline-block underline underline-offset-4"
      >
        Resell at your own price →
      </Link>
    </aside>
  );
}
