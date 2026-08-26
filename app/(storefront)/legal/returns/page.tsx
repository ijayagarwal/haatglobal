import type { Metadata } from "next";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/legal/returns` },
  title: "Returns Policy",
  description: `Damaged, wrong, or never arrived — how ${siteInfo.brandName} makes it right.`,
};

export default function ReturnsPage() {
  return (
    <>
      <h1>Returns Policy</h1>
      <p className="lede">If something isn't right, we'll make it right.</p>

      <p>
        Most of what we sell is handmade. Variation in colour, weave, or finish is part of the
        nature of the work — not a defect. But damaged, wrong, or missing items are something we
        cover, and the path is meant to be quick.
      </p>

      <h2>The simple rules</h2>
      <ul>
        <li>
          You have <strong>seven days from delivery</strong> to raise an issue.
        </li>
        <li>
          For non-arrival, the carrier's tracking is our evidence. You don't need photos for that
          path.
        </li>
        <li>
          For damaged or wrong items, two clear photos are usually enough. We don't ask you to wait
          while we go back and forth with the seller — we resolve it on our side.
        </li>
      </ul>

      <h2>How resolutions work</h2>
      <p>The route depends on the order value:</p>

      <h3>Under $50</h3>
      <p>
        <strong>Keep-It-Refund.</strong> We refund you and you keep the item. No return shipping, no
        waiting. Refunds are processed within three business days to the original payment method.
      </p>

      <h3>$50 to $500</h3>
      <p>
        We offer two options: a partial refund (no return), or a full refund with return shipping to
        a hub on our account. You choose.
      </p>

      <h3>Over $500</h3>
      <p>
        Full return with carrier pick-up. For verified defects, return shipping is on the seller.
        Refund is issued on return scan.
      </p>

      <h2>What's not eligible</h2>
      <ul>
        <li>Items damaged after delivery.</li>
        <li>Items returned without first opening a return through the order page.</li>
        <li>Custom or personalised items that match what you ordered.</li>
        <li>Hygiene-sensitive items once unsealed.</li>
      </ul>

      <h2>If a seller disputes</h2>
      <p>
        Sellers have 48 hours to contest a refund. If they do, the case goes to our team. We weigh
        the evidence — your photos, the carrier scan, the listing description — and decide within
        five business days. Decisions are explained in writing.
      </p>

      <h2>Duty refunds</h2>
      <p>
        Where duties were collected as part of your order total at checkout, the duty portion is
        refunded with the item refund. Where duties were collected by the destination carrier,
        recovery may take longer — we walk you through it.
      </p>

      <h2>How to start</h2>
      <p>Open the order from your account, click "Issue with order", and follow the prompts.</p>

      <h2>Contact</h2>
      <p>
        Stuck or unsure? Write to <a href={`mailto:${siteInfo.email}`}>{siteInfo.email}</a>. We read
        everything.
      </p>

      <h3>Last updated</h3>
      <p>{siteInfo.legalDraftedOn} — draft, pending counsel review.</p>
    </>
  );
}
