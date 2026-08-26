"use server";

/**
 * The First Hundred — admin review actions.
 *
 * Shortlisting a hundred out of a few thousand is a filtering-and-scoring
 * problem, so the only two writes here are "set the status" and "leave a
 * score and a note". Both audit-log, because a cohort decision that nobody
 * can trace back to a person is a decision that gets re-litigated.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { auditLogs, foundingApplications } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { APPLICATION_STATUSES } from "./review";

const reviewSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(APPLICATION_STATUSES as unknown as [string, ...string[]]),
  adminScore: z
    .string()
    .trim()
    .optional()
    .transform((v) => {
      if (!v) return null;
      const n = Number.parseInt(v, 10);
      return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
    }),
  adminNote: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export async function reviewFoundingApplication(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = reviewSchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
    adminScore: formData.get("adminScore") ?? undefined,
    adminNote: formData.get("adminNote") ?? undefined,
  });
  if (!parsed.success) redirect("/admin/first-hundred");
  const { id, status, adminScore, adminNote } = parsed.data;

  try {
    await db
      .update(foundingApplications)
      .set({
        status: status as never,
        adminScore,
        adminNote,
        reviewedAt: new Date(),
        reviewedByUserId: admin.id,
      })
      .where(eq(foundingApplications.id, id));

    await db.insert(auditLogs).values({
      actorId: admin.id,
      action: "founding.application_reviewed",
      targetType: "founding_application",
      targetId: id,
      payload: { status, adminScore, hasNote: Boolean(adminNote) },
    });
  } catch (err) {
    captureException(err, { area: "founding", action: "review-application", id });
  }

  log.info({ actorId: admin.id, id, status }, "founding application reviewed");
  revalidatePath("/admin/first-hundred");
  redirect(`/admin/first-hundred?highlight=${id}`);
}
