import type { Metadata } from "next";
import { siteInfo } from "@/lib/site-info";

export const metadata: Metadata = {
  alternates: { canonical: `${siteInfo.url}/legal/cookies` },
  title: "Cookie Policy",
  description: "The cookies haat sets, why, and how to control them.",
};

export default function CookiesPage() {
  return (
    <>
      <h1>Cookie Policy</h1>
      <p className="lede">Small files, plain English.</p>

      <p>
        Cookies are small files we store in your browser. We use them sparingly — only as many as
        the marketplace actually needs to work.
      </p>

      <h2>What we set</h2>

      <h3>Strictly necessary</h3>
      <p>These can't be turned off without breaking core functions.</p>
      <ul>
        <li>
          <strong>Session.</strong> Keeps you signed in (a Supabase auth cookie).
        </li>
        <li>
          <strong>Cart.</strong> Remembers what's in your cart between visits.
        </li>
        <li>
          <strong>haat_country.</strong> The country we detected for you, so we can show the right
          currency and shipping on first paint.
        </li>
        <li>
          <strong>haat_currency.</strong> The currency you picked, if you overrode the default.
        </li>
      </ul>

      <h3>Analytics</h3>
      <p>
        We track aggregate usage — which pages load slowly, what people search for — so we can fix
        the marketplace. No third-party advertising cookies. The interim analytics provider is
        first-party; we'll list any sub-processors here once instrumentation lands.
      </p>

      <h3>Marketing</h3>
      <p>
        We do not currently set marketing cookies. If we ever do, they will be opt-in and listed
        here before they're set.
      </p>

      <h2>Your controls</h2>
      <p>
        You can clear or block cookies in your browser settings at any time. Blocking the strictly
        necessary cookies will prevent sign-in and checkout from working.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about cookies: <a href={`mailto:${siteInfo.email}`}>{siteInfo.email}</a>.
      </p>

      <h3>Last updated</h3>
      <p>{siteInfo.legalDraftedOn} — draft, pending counsel review.</p>
    </>
  );
}
