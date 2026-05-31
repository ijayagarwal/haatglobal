import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";

/**
 * <Breadcrumbs /> — Design System v2 §09 B-02 top-of-page navigation.
 *
 * Slim trail above the product title: Home › Category › Title. The current
 * page (last segment) is not a link, marked `aria-current="page"`. Visual
 * is bone background + stone text + tiny CaretRight separator from Phosphor.
 *
 * Generic enough to use on other detail pages later (artisan story,
 * collection). The trail is supplied as an array of `{label, href}`;
 * the last item's `href` is ignored.
 */

export type BreadcrumbItem = {
  label: string;
  href?: string;
};

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" className="text-caption text-stone mb-6 md:mb-8">
      <ol className="flex flex-nowrap items-center gap-1.5 overflow-hidden md:flex-wrap">
        {items.map((item, i) => {
          const isLast = i === items.length - 1;
          // The trail can include duplicate labels in pathological cases
          // (a product titled the same as its category). href disambiguates;
          // for the last item we fall back to the label itself.
          const key = item.href ?? `tail-${item.label}`;
          return (
            <li
              key={key}
              // On mobile (no wrap) the current-page tail can be very
              // long; let only the last segment grow + truncate so the
              // upstream links stay visible. min-w-0 is the flex trick
              // that lets truncate actually clip.
              className={
                isLast
                  ? "flex min-w-0 flex-1 items-center gap-1.5 md:flex-initial"
                  : "flex shrink-0 items-center gap-1.5"
              }
            >
              {isLast || !item.href ? (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={
                    isLast
                      ? "text-stone/80 truncate md:overflow-visible md:whitespace-normal"
                      : "text-stone/80"
                  }
                  title={isLast ? item.label : undefined}
                >
                  {item.label}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="hover:text-ink underline-offset-4 hover:underline"
                >
                  {item.label}
                </Link>
              )}
              {!isLast && (
                <CaretRight
                  size={10}
                  weight="bold"
                  className="text-stone/50 shrink-0"
                  aria-hidden
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
