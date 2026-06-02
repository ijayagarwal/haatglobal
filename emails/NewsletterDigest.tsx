import { Button, Heading, Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./components/EmailLayout";

/**
 * NewsletterDigest — Plan P5.C066.
 *
 * Weekly editorial digest sent to subscribed mailing_list rows.
 * Curated by the cron (lib/newsletter/digest.ts) — featured
 * collection + a handful of featured products + an artisan story
 * pick of the week.
 *
 * Tone: editorial, restrained, not a sale flyer. Three sections
 * tops: the collection, the products, the artisan.
 */
export type NewsletterDigestProps = {
  featuredCollection?: { title: string; tease: string; url: string } | null;
  featuredProducts: Array<{ title: string; sellerName: string; url: string }>;
  featuredArtisan?: { name: string; craft: string; tease: string; url: string } | null;
  unsubscribeUrl: string;
};

export function NewsletterDigest({
  featuredCollection,
  featuredProducts,
  featuredArtisan,
  unsubscribeUrl,
}: NewsletterDigestProps) {
  return (
    <EmailLayout preview={previewLine(featuredCollection, featuredProducts)}>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "12px 0 8px",
          textTransform: "uppercase",
        }}
      >
        The haat journal · this week
      </Text>
      <Heading
        as="h1"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "26px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "0 0 12px",
          lineHeight: "1.2",
        }}
      >
        Stories woven by hand.
      </Heading>
      <Text style={{ fontSize: "15px", lineHeight: "1.65", color: emailStyles.INK, margin: 0 }}>
        A short pick of what's new on the haat this week — a collection, a few products, and one
        maker's story. We won't be in your inbox more than once a week.
      </Text>

      {featuredCollection && (
        <Section
          kicker="Collection"
          heading={featuredCollection.title}
          body={featuredCollection.tease}
          ctaLabel="Open the collection"
          ctaUrl={featuredCollection.url}
        />
      )}

      {featuredProducts.length > 0 && (
        <>
          <Text
            style={{
              fontSize: "11px",
              color: emailStyles.STONE,
              letterSpacing: "1.5px",
              margin: "24px 0 8px",
              textTransform: "uppercase",
            }}
          >
            New on the haat
          </Text>
          <ul style={{ margin: "0 0 8px", paddingInlineStart: "16px" }}>
            {featuredProducts.map((p) => (
              <li key={p.url} style={{ marginBottom: "6px" }}>
                <a href={p.url} style={{ color: emailStyles.INK, textDecoration: "underline" }}>
                  {p.title}
                </a>
                <span style={{ color: emailStyles.STONE }}> — {p.sellerName}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {featuredArtisan && (
        <Section
          kicker={`Artisan · ${featuredArtisan.craft}`}
          heading={featuredArtisan.name}
          body={featuredArtisan.tease}
          ctaLabel="Read their story"
          ctaUrl={featuredArtisan.url}
        />
      )}

      <Text
        style={{
          fontSize: "12px",
          color: emailStyles.STONE,
          margin: "32px 0 0",
        }}
      >
        Receiving these by accident?{" "}
        <a href={unsubscribeUrl} style={{ color: emailStyles.STONE }}>
          Unsubscribe with one click
        </a>
        .
      </Text>
    </EmailLayout>
  );
}

function Section({
  kicker,
  heading,
  body,
  ctaLabel,
  ctaUrl,
}: {
  kicker: string;
  heading: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
}) {
  return (
    <>
      <Text
        style={{
          fontSize: "11px",
          color: emailStyles.STONE,
          letterSpacing: "1.5px",
          margin: "24px 0 6px",
          textTransform: "uppercase",
        }}
      >
        {kicker}
      </Text>
      <Heading
        as="h2"
        style={{
          fontFamily: "Georgia, serif",
          fontSize: "20px",
          fontWeight: 400,
          color: emailStyles.INK,
          margin: "0 0 6px",
        }}
      >
        {heading}
      </Heading>
      <Text
        style={{
          fontSize: "14px",
          lineHeight: "1.6",
          color: emailStyles.INK,
          margin: "0 0 12px",
        }}
      >
        {body}
      </Text>
      <Button
        href={ctaUrl}
        style={{
          backgroundColor: emailStyles.INK,
          color: emailStyles.PAPER,
          fontSize: "14px",
          fontWeight: 500,
          padding: "10px 20px",
          borderRadius: "3px",
          textDecoration: "none",
          display: "inline-block",
        }}
      >
        {ctaLabel}
      </Button>
    </>
  );
}

function previewLine(
  collection: NewsletterDigestProps["featuredCollection"],
  products: NewsletterDigestProps["featuredProducts"],
): string {
  if (collection) return `This week: ${collection.title}.`;
  if (products[0]) return `New on the haat: ${products[0].title}.`;
  return "From the haat — stories woven by hand.";
}

NewsletterDigest.PreviewProps = {
  featuredCollection: {
    title: "Diwali Edit",
    tease: "Brass diyas, marigold textiles, and a few pieces that catch every light.",
    url: "https://www.ganges.world/collections/diwali-edit",
  },
  featuredProducts: [
    {
      title: "Banarasi silk wrap",
      sellerName: "Priya Sharma",
      url: "https://www.ganges.world/products/banarasi-silk-wrap",
    },
    {
      title: "Channapatna stacking blocks",
      sellerName: "Rajesh Kumar",
      url: "https://www.ganges.world/products/channapatna-stacking-blocks",
    },
  ],
  featuredArtisan: {
    name: "Sumitra Devi",
    craft: "Madhubani painting",
    tease:
      "Forty years at the same kitchen-table easel; her cranes have travelled to fifteen countries.",
    url: "https://www.ganges.world/sellers/sumitra-devi",
  },
  unsubscribeUrl: "https://www.ganges.world/newsletter/unsubscribe?token=abc",
} as NewsletterDigestProps;

export default NewsletterDigest;
