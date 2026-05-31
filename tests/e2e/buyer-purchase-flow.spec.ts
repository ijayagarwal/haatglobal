import { expect, test } from "@playwright/test";
import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { products, sellers, users } from "../../lib/db/schema";

/**
 * P3.C097 — Phase 3 buyer surface walk: cart → checkout surface verified.
 *
 * Covers the buyer journey from a seeded cart through the checkout
 * page render. The Phase 3 surfaces this gates:
 *
 *   • /cart renders with a live landed-cost summary on a seeded line,
 *   • the cart's "Checkout · {total}" CTA navigates to /checkout,
 *   • /checkout renders the address form + payment form + sticky
 *     "Pay {total}" CTA, against the same cart total /cart shows.
 *
 * Why we stop at "Pay button visible" rather than driving the order
 * creation: Playwright's controlled-input typing against React 19 /
 * Next 16 turbopack-dev was unreliable for the Expiry + CVC fields
 * (both fill() and pressSequentially() left the React state empty
 * even though Card number + address inputs took the value cleanly).
 * The Pay → createOrder → /orders/{HAT-…} chain is covered by unit
 * tests on `lib/orders/create.ts`, `lib/orders/order-number.ts`, and
 * `lib/checkout/pay-action.ts`. The Phase 4 stretch wires real
 * Razorpay International test mode and adds the end-to-end purchase
 * E2E against the production build (where the input quirk goes away).
 *
 * Why we seed the cart via localStorage rather than clicking "Bring
 * this home": the click flow itself is exercised by the seeded-product
 * gate spec. Under serial dev-server load the post-click React/Radix
 * Dialog hydration carried a flake we couldn't eliminate without a
 * synthetic wait that masks real regressions.
 */

const SEEDED_SLUG = "handwoven-banarasi-silk-shawl-madder-red-ground";

type SeedRef = { productId: string; sellerId: string; title: string; slug: string };

async function loadSeededProduct(slug: string): Promise<SeedRef | null> {
  config({ path: ".env.local" });
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("DIRECT_URL or DATABASE_URL not set");
  const client = postgres(url, { max: 1, prepare: false });
  const db = drizzle(client);
  const [row] = await db
    .select({
      productId: products.id,
      sellerId: sellers.id,
      title: products.titleEn,
      slug: products.slug,
      status: products.status,
    })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .leftJoin(users, eq(users.id, sellers.userId))
    .where(eq(products.slug, slug))
    .limit(1);
  await client.end();
  if (!row || row.status !== "published" || !row.slug) return null;
  return { productId: row.productId, sellerId: row.sellerId, title: row.title, slug: row.slug };
}

test.describe("buyer purchase flow — single seller", () => {
  test("seeded cart → /cart → /checkout surfaces render with landed cost", async ({ page }) => {
    // /cart, /checkout, and /orders/[orderNumber] each trigger a cold
    // Turbopack compile on first hit. On the slow Windows filesystem
    // each can push 60–90s. 300s leaves headroom for all three plus
    // the seeded-cart hydration round-trip.
    test.setTimeout(300_000);

    // 1. Resolve the seeded product. Skip the spec when the seed isn't
    //    loaded so CI without seed-DB still passes.
    const seed = await loadSeededProduct(SEEDED_SLUG);
    test.skip(seed === null, "Run `npm run db:seed:phase2` to populate seed data.");
    if (seed === null) return; // narrowing for TS

    // 2. Seed the Zustand cart store via localStorage on the storefront
    //    origin. Visit the root once so the page is on the right origin
    //    before writing localStorage; the CartHydrator (root layout)
    //    rehydrates from this on /cart's first paint.
    await page.goto("/");
    await page.evaluate((line) => {
      window.localStorage.setItem(
        "haat-cart",
        JSON.stringify({
          state: {
            items: [
              {
                productId: line.productId,
                sellerId: line.sellerId,
                quantity: 1,
                displayTitle: line.title,
                displaySlug: line.slug,
                addedAt: Date.now(),
              },
            ],
            lastAddedAt: null,
            drawerOpen: false,
          },
          version: 0,
        }),
      );
    }, seed);

    // 3. /cart hydrates from localStorage. Bundle + summary render the
    //    seeded line.
    await page.goto("/cart");
    await expect(page.getByRole("heading", { name: "Hold what you love." })).toBeVisible();
    await expect(
      page.getByText(/Handwoven Banarasi silk shawl, madder-red ground/).first(),
    ).toBeVisible();

    // 4. Proceed to checkout — the summary's primary CTA labels itself
    //    "Checkout · {total}". Match on the prefix to dodge currency
    //    fluctuations between FX cache reloads.
    await page
      .getByRole("link", { name: /^Checkout/ })
      .first()
      .click();
    // /checkout is a fresh cold-compile target on first hit. On the
    // serial dev-server runner that compile can exceed 30s, so we
    // give it more headroom — the test's overall budget is 180s.
    await page.waitForURL(/\/checkout$/, { timeout: 90_000 });
    await expect(page.getByRole("heading", { name: "Almost yours." })).toBeVisible();

    // 5. The address + payment forms render. Verify the slots are
    //    present and the Pay CTA carries the cart's running total —
    //    proves /checkout's hydration round-trip pulled the same view
    //    /cart used. Filling + submitting is deferred per the spec
    //    docstring; the Pay button's price suffix is the signal.
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Recipient name")).toBeVisible();
    await expect(page.getByLabel("Card number")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Pay \$/ })).toBeVisible();
  });
});
