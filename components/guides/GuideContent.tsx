import Link from "next/link";
import { isInternalHref, parseInline } from "@/lib/guides/inline";
import type { GuideBlock } from "@/lib/guides/types";

/**
 * Renders a guide's typed block body. Inline `[label](/path)` links are
 * parsed and rendered as <Link> (internal) or <a> (external) — never via
 * dangerouslySetInnerHTML, so authored content can't inject markup.
 *
 * Keys are content-derived (not array indices): a guide's blocks and list
 * items are static and unique, so this is both stable and lint-clean.
 */

const LINK_CLASS = "text-ink underline underline-offset-4 decoration-mist hover:decoration-ink";

export function InlineText({ text }: { text: string }) {
  const tokens = parseInline(text);
  return (
    <>
      {tokens.map((token) => {
        if (token.t === "text") return token.value;
        const key = `${token.href}|${token.label}`;
        if (isInternalHref(token.href)) {
          return (
            <Link key={key} href={token.href} className={LINK_CLASS}>
              {token.label}
            </Link>
          );
        }
        return (
          <a key={key} href={token.href} target="_blank" rel="noreferrer" className={LINK_CLASS}>
            {token.label}
          </a>
        );
      })}
    </>
  );
}

function blockKey(block: GuideBlock): string {
  switch (block.kind) {
    case "list":
      return `list:${block.items.join("|")}`;
    default:
      return `${block.kind}:${block.text}`;
  }
}

export function GuideContent({ blocks }: { blocks: GuideBlock[] }) {
  return (
    <div className="flex flex-col gap-5">
      {blocks.map((block) => {
        const key = blockKey(block);
        switch (block.kind) {
          case "h2":
            return (
              <h2 key={key} className="font-serif text-h3 text-ink mt-6 leading-snug">
                {block.text}
              </h2>
            );
          case "p":
            return (
              <p key={key} className="text-body text-stone leading-relaxed">
                <InlineText text={block.text} />
              </p>
            );
          case "list":
            return block.ordered ? (
              <ol
                key={key}
                className="text-body text-stone marker:text-stone flex list-decimal flex-col gap-2 ps-5 leading-relaxed"
              >
                {block.items.map((item) => (
                  <li key={item} className="ps-1">
                    <InlineText text={item} />
                  </li>
                ))}
              </ol>
            ) : (
              <ul
                key={key}
                className="text-body text-stone marker:text-stone/60 flex list-disc flex-col gap-2 ps-5 leading-relaxed"
              >
                {block.items.map((item) => (
                  <li key={item} className="ps-1">
                    <InlineText text={item} />
                  </li>
                ))}
              </ul>
            );
          case "note":
            return (
              <aside
                key={key}
                className="border-mist bg-bone-d/40 text-body-sm text-stone rounded-card border p-4 leading-relaxed"
              >
                <InlineText text={block.text} />
              </aside>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
