"use server";

/**
 * Admin Collection actions — Plan P6.C016-018.
 *
 * CRUD for India Collections. Every action is gated by
 * requireAdmin + writes to auditLogs so editorial moves are
 * traceable. Slugs are derived from the name on create, with a
 * uniqueness probe; admins can edit them later if needed.
 *
 * Schedule: the publishedAt column doubles as the "publish at"
 * timestamp. publishedAt in the future = scheduled; publishedAt
 * <= now = live. The homepage + collections-index queries
 * enforce the time gate (P6.C017).
 */

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, collectionProducts, collections, products } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { makeSlugCandidate } from "@/lib/seller/slug";

const stringOrNull = z
  .string()
  .max(2000)
  .optional()
  .transform((v) => (v && v.trim() !== "" ? v.trim() : null));

const createSchema = z.object({
  nameEn: z.string().trim().min(2).max(120),
  kicker: stringOrNull,
});

const updateSchema = z.object({
  collectionId: z.string().uuid(),
  nameEn: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(120),
  kicker: stringOrNull,
  introEn: z
    .string()
    .max(8000)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null)),
  heroImageUrl: z
    .string()
    .max(2000)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : null))
    .refine(
      (v) => v === null || /^https?:\/\//.test(v),
      "Hero image URL must start with http:// or https://",
    ),
  heroOverlayTint: stringOrNull,
  position: z.coerce.number().int().min(0).max(9999),
});

const scheduleSchema = z.object({
  collectionId: z.string().uuid(),
  publishAt: z
    .string()
    .min(1)
    .transform((v) => new Date(v))
    .refine((d) => !Number.isNaN(d.getTime()), "Pick a valid date and time"),
});

const featureSchema = z.object({
  collectionId: z.string().uuid(),
  isFeatured: z.coerce.boolean(),
});

const productAddSchema = z.object({
  collectionId: z.string().uuid(),
  productId: z.string().uuid(),
  position: z.coerce.number().int().min(0).max(9999).default(0),
});

const productRemoveSchema = z.object({
  collectionId: z.string().uuid(),
  productId: z.string().uuid(),
});

export type AdminCollectionState = {
  ok: boolean;
  message?: string;
  collectionId?: string;
};

export async function createCollection(
  _prev: AdminCollectionState | undefined,
  formData: FormData,
): Promise<AdminCollectionState> {
  const admin = await requireAdmin("/admin/collections");

  const parsed = createSchema.safeParse({
    nameEn: formData.get("nameEn"),
    kicker: formData.get("kicker") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const { nameEn, kicker } = parsed.data;

  const slug = await uniqueSlug(makeSlugCandidate(nameEn));

  let collectionId: string;
  try {
    const [row] = await db
      .insert(collections)
      .values({
        slug,
        nameEn,
        kicker,
        curatorId: admin.id,
        position: 0,
      })
      .returning({ id: collections.id });
    collectionId = row.id;
  } catch (err) {
    captureException(err, { area: "admin", action: "collection-create" });
    return { ok: false, message: "Couldn't create the collection — please try again." };
  }

  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.create",
    targetType: "collection",
    targetId: collectionId,
    payload: { slug, nameEn },
  });

  log.info({ actorId: admin.id, collectionId, slug }, "admin created collection");
  revalidatePath("/admin/collections");
  redirect(`/admin/collections/${collectionId}`);
}

export async function updateCollection(
  _prev: AdminCollectionState | undefined,
  formData: FormData,
): Promise<AdminCollectionState> {
  const admin = await requireAdmin("/admin/collections");

  const parsed = updateSchema.safeParse({
    collectionId: formData.get("collectionId"),
    nameEn: formData.get("nameEn"),
    slug: formData.get("slug"),
    kicker: formData.get("kicker") ?? undefined,
    introEn: formData.get("introEn") ?? undefined,
    heroImageUrl: formData.get("heroImageUrl") ?? undefined,
    heroOverlayTint: formData.get("heroOverlayTint") ?? undefined,
    position: formData.get("position"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const data = parsed.data;
  const normalizedSlug = makeSlugCandidate(data.slug);

  try {
    await db
      .update(collections)
      .set({
        nameEn: data.nameEn,
        slug: normalizedSlug,
        kicker: data.kicker,
        introEn: data.introEn,
        heroImageUrl: data.heroImageUrl,
        heroOverlayTint: data.heroOverlayTint,
        position: data.position,
      })
      .where(eq(collections.id, data.collectionId));
  } catch (err) {
    captureException(err, { area: "admin", action: "collection-update" });
    return { ok: false, message: "Couldn't save changes — slug may collide." };
  }

  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.update",
    targetType: "collection",
    targetId: data.collectionId,
    payload: { slug: normalizedSlug, nameEn: data.nameEn },
  });

  revalidatePath("/admin/collections");
  revalidatePath(`/admin/collections/${data.collectionId}`);
  revalidatePath(`/collections/${normalizedSlug}`);
  return { ok: true, message: "Saved." };
}

/**
 * Schedule the collection to appear live at a future timestamp.
 * The homepage + index pages gate on publishedAt <= now() so no
 * cron is needed — time gates the read.
 */
export async function scheduleCollection(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/collections");
  const parsed = scheduleSchema.safeParse({
    collectionId: formData.get("collectionId"),
    publishAt: formData.get("publishAt"),
  });
  if (!parsed.success) return;
  const { collectionId, publishAt } = parsed.data;

  await db
    .update(collections)
    .set({ publishedAt: publishAt })
    .where(eq(collections.id, collectionId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.schedule",
    targetType: "collection",
    targetId: collectionId,
    payload: { publishAt: publishAt.toISOString() },
  });
  revalidatePath("/admin/collections");
  revalidatePath(`/admin/collections/${collectionId}`);
}

export async function publishCollectionNow(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/collections");
  const collectionId = String(formData.get("collectionId") ?? "");
  if (!collectionId) return;
  const now = new Date();
  await db.update(collections).set({ publishedAt: now }).where(eq(collections.id, collectionId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.publish",
    targetType: "collection",
    targetId: collectionId,
    payload: { publishedAt: now.toISOString() },
  });
  revalidatePath("/admin/collections");
  revalidatePath(`/admin/collections/${collectionId}`);
}

export async function unpublishCollection(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/collections");
  const collectionId = String(formData.get("collectionId") ?? "");
  if (!collectionId) return;
  await db
    .update(collections)
    .set({ publishedAt: null, isFeatured: false })
    .where(eq(collections.id, collectionId));
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.unpublish",
    targetType: "collection",
    targetId: collectionId,
    payload: {},
  });
  revalidatePath("/admin/collections");
  revalidatePath(`/admin/collections/${collectionId}`);
}

/**
 * Toggle the homepage hero flag. Soft contract from the schema
 * comment: at most one isFeatured=true at a time. When promoting
 * one, demote everything else atomically so the homepage doesn't
 * race during the flip.
 */
export async function setFeaturedCollection(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/collections");
  const parsed = featureSchema.safeParse({
    collectionId: formData.get("collectionId"),
    isFeatured: formData.get("isFeatured"),
  });
  if (!parsed.success) return;
  const { collectionId, isFeatured } = parsed.data;

  if (isFeatured) {
    await db.transaction(async (tx) => {
      await tx.update(collections).set({ isFeatured: false }).where(sql`true`);
      await tx
        .update(collections)
        .set({ isFeatured: true })
        .where(eq(collections.id, collectionId));
    });
  } else {
    await db.update(collections).set({ isFeatured: false }).where(eq(collections.id, collectionId));
  }

  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.feature",
    targetType: "collection",
    targetId: collectionId,
    payload: { isFeatured },
  });
  revalidatePath("/");
  revalidatePath("/admin/collections");
  revalidatePath(`/admin/collections/${collectionId}`);
}

export async function addProductToCollection(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/collections");
  const parsed = productAddSchema.safeParse({
    collectionId: formData.get("collectionId"),
    productId: formData.get("productId"),
    position: formData.get("position") ?? 0,
  });
  if (!parsed.success) return;
  const { collectionId, productId, position } = parsed.data;

  // Probe product exists + is published — surface a clean noop
  // instead of an FK error if the admin pastes a stale id.
  const [product] = await db
    .select({ id: products.id, status: products.status })
    .from(products)
    .where(eq(products.id, productId))
    .limit(1);
  if (!product || product.status !== "published") return;

  try {
    await db
      .insert(collectionProducts)
      .values({ collectionId, productId, position })
      .onConflictDoUpdate({
        target: [collectionProducts.collectionId, collectionProducts.productId],
        set: { position },
      });
  } catch (err) {
    captureException(err, { area: "admin", action: "collection-add-product" });
    return;
  }

  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.add_product",
    targetType: "collection",
    targetId: collectionId,
    payload: { productId, position },
  });
  revalidatePath(`/admin/collections/${collectionId}`);
}

export async function removeProductFromCollection(formData: FormData): Promise<void> {
  const admin = await requireAdmin("/admin/collections");
  const parsed = productRemoveSchema.safeParse({
    collectionId: formData.get("collectionId"),
    productId: formData.get("productId"),
  });
  if (!parsed.success) return;
  const { collectionId, productId } = parsed.data;

  await db
    .delete(collectionProducts)
    .where(
      sql`${collectionProducts.collectionId} = ${collectionId} AND ${collectionProducts.productId} = ${productId}`,
    );
  await db.insert(auditLogs).values({
    actorId: admin.id,
    action: "collection.remove_product",
    targetType: "collection",
    targetId: collectionId,
    payload: { productId },
  });
  revalidatePath(`/admin/collections/${collectionId}`);
}

// ---------------------------------------------------------------------------

async function uniqueSlug(base: string): Promise<string> {
  let candidate = base;
  let attempt = 0;
  while (attempt < 50) {
    const [hit] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(eq(collections.slug, candidate))
      .limit(1);
    if (!hit) return candidate;
    attempt += 1;
    candidate = `${base}-${attempt + 1}`;
  }
  // Last-ditch — very unlikely
  return `${base}-${Date.now().toString(36)}`;
}
