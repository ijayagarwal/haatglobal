"use server";

/**
 * Support ticket actions — Plan P5.C082, P5.C084.
 *
 * createTicket  — buyer/seller/guest submits a contact form
 * postTicketMessage (admin) — replies inside the threaded view
 * setTicketStatus (admin) — open / in_progress / resolved / closed
 *
 * Tags are seeded from any AI-deflection categories the helper
 * surfaced (one-to-many tags). The admin queue (P5.C084) filters
 * by these.
 */

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getProfile, requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { supportMessages, supportTickets } from "@/lib/db/schema";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { nextStatusAfterAdminReply } from "./ticket-lifecycle";

export type CreateTicketState = {
  ok: boolean;
  message?: string;
  ticketId?: string;
};

const createSchema = z.object({
  email: z.string().email("That doesn't look like an email."),
  name: z
    .string()
    .max(120)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
  subject: z.string().min(4, "Add a short subject so we can triage faster.").max(200),
  body: z.string().min(20, "Tell us a little more — at least 20 characters.").max(8_000),
  tagsRaw: z
    .string()
    .max(500)
    .optional()
    .transform((v) => (v && v.trim() !== "" ? v.trim() : undefined)),
});

export async function createTicket(
  _prev: CreateTicketState | undefined,
  form: FormData,
): Promise<CreateTicketState> {
  const profile = await getProfile();

  const parsed = createSchema.safeParse({
    email: form.get("email"),
    name: form.get("name") ?? undefined,
    subject: form.get("subject"),
    body: form.get("body"),
    tagsRaw: form.get("tags") ?? undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the contact form.",
    };
  }
  const input = parsed.data;

  const tags = input.tagsRaw
    ? input.tagsRaw
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .slice(0, 5)
    : [];

  let ticketId: string;
  try {
    const result = await db.transaction(async (tx) => {
      const [ticket] = await tx
        .insert(supportTickets)
        .values({
          userId: profile?.id ?? null,
          email: input.email.toLowerCase(),
          name: input.name ?? profile?.name ?? null,
          subject: input.subject,
          status: "open",
          source: "contact_form",
          tags,
        })
        .returning({ id: supportTickets.id });
      if (!ticket) throw new Error("ticket insert returned no row");

      await tx.insert(supportMessages).values({
        ticketId: ticket.id,
        author: "user",
        authorUserId: profile?.id ?? null,
        body: input.body,
      });

      return ticket.id;
    });
    ticketId = result;
  } catch (err) {
    captureException(err, { area: "support", action: "create-ticket" });
    return {
      ok: false,
      message: "Couldn't open the ticket — please try again.",
    };
  }

  log.info(
    { ticketId, userId: profile?.id ?? null, tagsCount: tags.length },
    "support ticket created",
  );
  track({
    event: "support_ticket_created",
    distinctId: profile?.id ?? null,
    properties: { ticketId, tagsCount: tags.length },
  });

  revalidatePath("/admin/support");
  return { ok: true, message: "Ticket opened. We'll reply within a business day.", ticketId };
}

// ---------------------------------------------------------------------------
// Admin actions
// ---------------------------------------------------------------------------

export type AdminTicketActionState = {
  ok: boolean;
  message?: string;
};

const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().min(2, "Your reply is too short.").max(8_000),
});

export async function postTicketMessage(
  _prev: AdminTicketActionState | undefined,
  form: FormData,
): Promise<AdminTicketActionState> {
  const profile = await requireAdmin("/admin/support");

  const parsed = replySchema.safeParse({
    ticketId: form.get("ticketId"),
    body: form.get("body"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the reply." };
  }
  const input = parsed.data;

  const [ticket] = await db
    .select({
      id: supportTickets.id,
      status: supportTickets.status,
      firstResponseAt: supportTickets.firstResponseAt,
      userId: supportTickets.userId,
      subject: supportTickets.subject,
    })
    .from(supportTickets)
    .where(eq(supportTickets.id, input.ticketId))
    .limit(1);
  if (!ticket) return { ok: false, message: "Ticket not found." };

  const now = new Date();

  try {
    await db.transaction(async (tx) => {
      await tx.insert(supportMessages).values({
        ticketId: ticket.id,
        author: "admin",
        authorUserId: profile.id,
        body: input.body,
      });

      const next = nextStatusAfterAdminReply(ticket);
      await tx
        .update(supportTickets)
        .set({
          status: next,
          firstResponseAt: ticket.firstResponseAt ?? now,
          assignedToUserId: profile.id,
        })
        .where(eq(supportTickets.id, ticket.id));
    });
  } catch (err) {
    captureException(err, {
      area: "support",
      action: "admin-reply",
      ticketId: ticket.id,
    });
    return { ok: false, message: "Couldn't send the reply — please try again." };
  }

  // Notify the ticket's user when one is attached (guest tickets
  // just get the email path — added in P6 inbound-email polish).
  if (ticket.userId) {
    void createNotification({
      userId: ticket.userId,
      kind: "support_reply",
      title: "Support replied to your ticket",
      body: ticket.subject,
      href: "/account/support",
      dedupeKey: `support:${ticket.id}:${now.toISOString()}`,
    });
  }

  revalidatePath(`/admin/support/${ticket.id}`);
  revalidatePath("/admin/support");
  return { ok: true, message: "Reply sent." };
}

/**
 * assignTicketToMe — Plan P6.C009. Flips assignedToUserId to the
 * caller's admin id so other admins know who's on it. Used by the
 * "Take it" button on the queue + ticket detail page.
 */
export async function assignTicketToMe(formData: FormData): Promise<void> {
  const profile = await requireAdmin("/admin/support");
  const ticketId = String(formData.get("ticketId") ?? "");
  if (!ticketId) return;

  try {
    await db
      .update(supportTickets)
      .set({ assignedToUserId: profile.id })
      .where(eq(supportTickets.id, ticketId));
  } catch (err) {
    captureException(err, {
      area: "support",
      action: "assign-to-me",
      ticketId,
    });
    return;
  }

  log.info({ actorId: profile.id, ticketId }, "support ticket self-assigned");
  revalidatePath(`/admin/support/${ticketId}`);
  revalidatePath("/admin/support");
}

const statusSchema = z.object({
  ticketId: z.string().uuid(),
  status: z.enum(["open", "in_progress", "resolved", "closed"]),
});

export async function setTicketStatus(
  _prev: AdminTicketActionState | undefined,
  form: FormData,
): Promise<AdminTicketActionState> {
  await requireAdmin("/admin/support");

  const parsed = statusSchema.safeParse({
    ticketId: form.get("ticketId"),
    status: form.get("status"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid status." };
  }
  const input = parsed.data;

  try {
    await db
      .update(supportTickets)
      .set({
        status: input.status,
        resolvedAt: input.status === "resolved" ? new Date() : null,
      })
      .where(eq(supportTickets.id, input.ticketId));
  } catch (err) {
    captureException(err, {
      area: "support",
      action: "set-status",
      ticketId: input.ticketId,
    });
    return { ok: false, message: "Couldn't update status — please try again." };
  }

  revalidatePath(`/admin/support/${input.ticketId}`);
  revalidatePath("/admin/support");
  return { ok: true, message: `Status: ${input.status}.` };
}
