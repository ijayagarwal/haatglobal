"use server";

/**
 * Seller taxonomy proposals + admin review.
 *
 * proposeSubcategory (seller) — "the shelf I need doesn't exist". Records the
 *   request and stamps the product with the proposal id. The listing is NOT
 *   blocked: it publishes with no shelf, and approval backfills it.
 * reviewCategoryProposal (admin) — approve (creates the live shelf + backfills
 *   every product waiting on it) or reject (with a reason the seller sees).
 *
 * The split is the point: a seller can write anything, and nothing they write
 * reaches a buyer-facing filter until an admin approves it.
 */

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireSeller } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { categories, categoryProposals, products, sellers, subcategories } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { captureException } from "@/lib/observability/capture";
import {
  proposeSubcategorySchema,
  reviewProposalSchema,
  slugifyLabel,
  uniqueSlug,
} from "./proposal-schemas";
import { subcategoriesFor } from "./subcategories";

export type ProposalActionState = {
  ok: boolean;
  message?: string;
  fieldErrors?: Record<string, string>;
};

function fieldErrorsFrom(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Seller: propose a shelf
// ---------------------------------------------------------------------------

export async function proposeSubcategory(
  _prev: ProposalActionState | undefined,
  form: FormData,
): Promise<ProposalActionState> {
  const profile = await requireSeller("/seller/listings");

  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = proposeSubcategorySchema.safeParse({
    productId: str("productId"),
    categorySlug: str("categorySlug"),
    label: str("label"),
    note: str("note"),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  }
  const input = parsed.data;

  // Ownership: the product must be this seller's.
  const [owned] = await db
    .select({ productId: products.id, sellerId: sellers.id })
    .from(products)
    .innerJoin(sellers, eq(sellers.id, products.sellerId))
    .where(and(eq(products.id, input.productId), eq(sellers.userId, profile.id)))
    .limit(1);
  if (!owned) return { ok: false, message: "Product not found." };

  const [category] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.slug, input.categorySlug), eq(categories.active, true)))
    .limit(1);
  if (!category) {
    return { ok: false, fieldErrors: { categorySlug: "Pick a category from the list." } };
  }

  // If the shelf already exists (curated or approved) the seller doesn't need
  // a proposal — point them at it instead of queuing a duplicate for review.
  const wanted = slugifyLabel(input.label);
  const curated = subcategoriesFor(input.categorySlug);
  const [existingApproved] = await db
    .select({ slug: subcategories.slug, label: subcategories.label })
    .from(subcategories)
    .where(and(eq(subcategories.categoryId, category.id), eq(subcategories.slug, wanted)))
    .limit(1);
  const existing = curated.find((s) => s.slug === wanted) ?? existingApproved;
  if (existing) {
    return {
      ok: false,
      fieldErrors: {
        label: `"${existing.label}" already exists in this category — pick it from the list.`,
      },
    };
  }

  try {
    const proposalId = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(categoryProposals)
        .values({
          sellerId: owned.sellerId,
          kind: "subcategory",
          parentCategoryId: category.id,
          proposedLabel: input.label,
          note: input.note ?? null,
          status: "pending",
        })
        .returning({ id: categoryProposals.id });
      if (!row) throw new Error("proposal insert returned no row");

      // Stamp the product so approval can backfill its shelf.
      await tx
        .update(products)
        .set({ categoryProposalId: row.id })
        .where(eq(products.id, owned.productId));

      return row.id;
    });

    log.info(
      { proposalId, sellerId: owned.sellerId, categorySlug: input.categorySlug },
      "subcategory proposed",
    );
  } catch (err) {
    captureException(err, { area: "taxonomy", action: "propose-subcategory" });
    return { ok: false, message: "Couldn't send that — please try again." };
  }

  revalidatePath("/admin/categories");
  return {
    ok: true,
    message:
      "Sent for review. Your listing publishes as normal — we'll file it under the new shelf once it's approved.",
  };
}

// ---------------------------------------------------------------------------
// Admin: review
// ---------------------------------------------------------------------------

export async function reviewCategoryProposal(
  _prev: ProposalActionState | undefined,
  form: FormData,
): Promise<ProposalActionState> {
  const admin = await requireAdmin("/admin/categories");

  const str = (k: string) => {
    const v = form.get(k);
    return typeof v === "string" ? v : "";
  };
  const parsed = reviewProposalSchema.safeParse({
    proposalId: str("proposalId"),
    decision: str("decision"),
    label: str("label"),
    reviewNote: str("reviewNote"),
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error.issues) };
  }
  const input = parsed.data;

  const [proposal] = await db
    .select({
      id: categoryProposals.id,
      kind: categoryProposals.kind,
      status: categoryProposals.status,
      parentCategoryId: categoryProposals.parentCategoryId,
      proposedLabel: categoryProposals.proposedLabel,
      sellerId: categoryProposals.sellerId,
    })
    .from(categoryProposals)
    .where(eq(categoryProposals.id, input.proposalId))
    .limit(1);
  if (!proposal) return { ok: false, message: "Proposal not found." };
  if (proposal.status !== "pending") {
    return { ok: false, message: `Already ${proposal.status}.` };
  }

  const now = new Date();

  if (input.decision === "reject") {
    await db
      .update(categoryProposals)
      .set({
        status: "rejected",
        reviewedByUserId: admin.id,
        reviewedAt: now,
        reviewNote: input.reviewNote ?? null,
      })
      .where(eq(categoryProposals.id, proposal.id));

    // The seller's product keeps publishing; it just never gains a shelf.
    // Clearing the stamp stops it hanging on a decision that's been made.
    await db
      .update(products)
      .set({ categoryProposalId: null })
      .where(eq(products.categoryProposalId, proposal.id));

    await notifySeller(proposal.sellerId, {
      title: "Your category suggestion wasn't added",
      body: input.reviewNote ?? proposal.proposedLabel,
    });

    revalidatePath("/admin/categories");
    return { ok: true, message: "Rejected — the seller has been told why." };
  }

  // ---- Approve -----------------------------------------------------------
  if (proposal.kind !== "subcategory" || !proposal.parentCategoryId) {
    // New top-level categories stay a human, out-of-band decision: they
    // reshape the whole storefront (nav, /c grid, hero art, SEO) and can't
    // be minted from a queue click.
    return {
      ok: false,
      message: "New top-level categories are added by hand — approve this one in the seed script.",
    };
  }
  const parentCategoryId = proposal.parentCategoryId;

  const [parent] = await db
    .select({ slug: categories.slug })
    .from(categories)
    .where(eq(categories.id, parentCategoryId))
    .limit(1);
  if (!parent) return { ok: false, message: "Parent category no longer exists." };

  const finalLabel = input.label ?? proposal.proposedLabel;
  const base = slugifyLabel(finalLabel);
  if (base.length < 2) {
    return { ok: false, fieldErrors: { label: "Use letters or numbers." } };
  }

  // Unique within the category, across BOTH the curated config and the rows
  // already approved — a collision either way would make ?sub= ambiguous.
  const approvedRows = await db
    .select({ slug: subcategories.slug })
    .from(subcategories)
    .where(eq(subcategories.categoryId, parentCategoryId));
  const taken = new Set<string>([
    ...subcategoriesFor(parent.slug).map((s) => s.slug),
    ...approvedRows.map((r) => r.slug),
  ]);
  const slug = uniqueSlug(base, taken);

  try {
    await db.transaction(async (tx) => {
      const [shelf] = await tx
        .insert(subcategories)
        .values({
          categoryId: parentCategoryId,
          slug,
          label: finalLabel,
          proposalId: proposal.id,
        })
        .returning({ id: subcategories.id });
      if (!shelf) throw new Error("subcategory insert returned no row");

      await tx
        .update(categoryProposals)
        .set({
          status: "approved",
          reviewedByUserId: admin.id,
          reviewedAt: now,
          reviewNote: input.reviewNote ?? null,
          resultSubcategoryId: shelf.id,
        })
        .where(eq(categoryProposals.id, proposal.id));

      // Backfill: every product that was waiting on this proposal now sits
      // on the new shelf, so the seller's already-published listings appear
      // under the filter the moment it goes live.
      await tx
        .update(products)
        .set({ subcategorySlug: slug, categoryProposalId: null })
        .where(eq(products.categoryProposalId, proposal.id));
    });
  } catch (err) {
    captureException(err, {
      area: "taxonomy",
      action: "approve-proposal",
      proposalId: proposal.id,
    });
    return { ok: false, message: "Couldn't approve that — please try again." };
  }

  log.info({ proposalId: proposal.id, slug, categorySlug: parent.slug }, "subcategory approved");

  await notifySeller(proposal.sellerId, {
    title: "Your category suggestion is live",
    body: `${finalLabel} — buyers can now filter by it.`,
    href: `/c/${parent.slug}?sub=${slug}`,
  });

  revalidatePath("/admin/categories");
  revalidatePath(`/c/${parent.slug}`);
  return { ok: true, message: `Approved — "${finalLabel}" is live in buyer filters.` };
}

/** Tell the proposing seller what happened. Never throws into the action. */
async function notifySeller(
  sellerId: string,
  input: { title: string; body: string; href?: string },
) {
  try {
    const [row] = await db
      .select({ userId: sellers.userId })
      .from(sellers)
      .where(eq(sellers.id, sellerId))
      .limit(1);
    if (!row?.userId) return;
    void createNotification({
      userId: row.userId,
      kind: "taxonomy_reviewed",
      title: input.title,
      body: input.body,
      href: input.href ?? "/seller/listings",
      dedupeKey: `taxonomy:${sellerId}:${input.title}:${Date.now()}`,
    });
  } catch (err) {
    captureException(err, { area: "taxonomy", action: "notify-seller" });
  }
}

/** Products still waiting on a pending proposal, for the admin queue count. */
export async function countProductsAwaitingProposal(proposalIds: string[]): Promise<number> {
  if (proposalIds.length === 0) return 0;
  const rows = await db
    .select({ id: products.id })
    .from(products)
    .where(inArray(products.categoryProposalId, proposalIds));
  return rows.length;
}
