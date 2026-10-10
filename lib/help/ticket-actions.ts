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
import { headers } from "next/headers";
import { z } from "zod";
import { getProfile, requireAdmin, requireUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { supportMessages, supportTickets } from "@/lib/db/schema";
import { sendSupportReplyEmail } from "@/lib/email/senders";
import { log } from "@/lib/log";
import { createNotification } from "@/lib/notifications/create";
import { track } from "@/lib/observability/analytics";
import { captureException } from "@/lib/observability/capture";
import { resolveClientIp } from "@/lib/security/client-ip";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { nextStatusAfterAdminReply, nextStatusAfterUserReply } from "./ticket-lifecycle";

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

  // Anyone can open a ticket signed out; a per-IP budget keeps a script
  // from flooding the support queue (signed-in buyers get more room).
  const verdict = checkRateLimit({
    namespace: "support-ticket",
    key: profile?.id ?? resolveClientIp(await headers()),
    limit: profile ? 20 : 5,
    windowSeconds: 3600,
  });
  if (!verdict.ok) {
    return {
      ok: false,
      message: "You've sent several messages already — we'll be in touch. Try again in an hour.",
    };
  }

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
      email: supportTickets.email,
      name: supportTickets.name,
    })
    .from(supportTickets)
    .where(eq(supportTickets.id, input.ticketId))
    .limit(1);
  if (!ticket) return { ok: false, message: "Ticket not found." };

  const now = new Date();

  let messageId: string;
  try {
    messageId = await db.transaction(async (tx) => {
      const [message] = await tx
        .insert(supportMessages)
        .values({
          ticketId: ticket.id,
          author: "admin",
          authorUserId: profile.id,
          body: input.body,
        })
        .returning({ id: supportMessages.id });
      if (!message) throw new Error("support message insert returned no row");

      const next = nextStatusAfterAdminReply(ticket);
      await tx
        .update(supportTickets)
        .set({
          status: next,
          firstResponseAt: ticket.firstResponseAt ?? now,
          assignedToUserId: profile.id,
        })
        .where(eq(supportTickets.id, ticket.id));

      return message.id;
    });
  } catch (err) {
    captureException(err, {
      area: "support",
      action: "admin-reply",
      ticketId: ticket.id,
    });
    return { ok: false, message: "Couldn't send the reply — please try again." };
  }

  // THE delivery path. Without this the reply only ever existed inside the
  // admin panel: guests have no account to read it in, and the in-app
  // notification below reaches signed-in users only. Idempotency-keyed on
  // the message id so a double-submit can't mail the person twice.
  void sendSupportReplyEmail({
    to: ticket.email,
    messageId,
    name: ticket.name,
    subject: ticket.subject,
    replyBody: input.body,
    hasAccount: ticket.userId !== null,
  });

  // Signed-in users also get it in the bell, linking to the thread where
  // they can write back.
  if (ticket.userId) {
    void createNotification({
      userId: ticket.userId,
      kind: "support_reply",
      title: "Support replied to your ticket",
      body: ticket.subject,
      href: `/account/support/${ticket.id}`,
      dedupeKey: `support:${ticket.id}:${messageId}`,
    });
  }

  revalidatePath(`/admin/support/${ticket.id}`);
  revalidatePath("/admin/support");
  revalidatePath(`/account/support/${ticket.id}`);
  return { ok: true, message: "Reply sent." };
}

// ---------------------------------------------------------------------------
// User follow-up
// ---------------------------------------------------------------------------

const followUpSchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().min(2, "Add a little more before sending.").max(8_000),
});

export type FollowUpState = {
  ok: boolean;
  message?: string;
};

/**
 * postTicketFollowUp — the ticket's own user writes back on their thread.
 *
 * Ownership is the gate: the ticket must belong to the caller. Guest
 * tickets (userId null) have no account thread and can't be followed up
 * here — those people reply to the support email instead, which is why the
 * reply email sets Reply-To to a monitored mailbox.
 *
 * A follow-up always reopens the ticket so it resurfaces in the admin queue.
 */
export async function postTicketFollowUp(
  _prev: FollowUpState | undefined,
  form: FormData,
): Promise<FollowUpState> {
  const profile = await requireUser("/account/support");

  const parsed = followUpSchema.safeParse({
    ticketId: form.get("ticketId"),
    body: form.get("body"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your reply." };
  }
  const input = parsed.data;

  const [ticket] = await db
    .select({
      id: supportTickets.id,
      status: supportTickets.status,
      userId: supportTickets.userId,
      subject: supportTickets.subject,
      assignedToUserId: supportTickets.assignedToUserId,
    })
    .from(supportTickets)
    .where(eq(supportTickets.id, input.ticketId))
    .limit(1);
  // Same not-found answer for a foreign ticket as a missing one — never
  // confirm that someone else's ticket id exists.
  if (!ticket || ticket.userId !== profile.id) {
    return { ok: false, message: "Ticket not found." };
  }

  try {
    await db.transaction(async (tx) => {
      await tx.insert(supportMessages).values({
        ticketId: ticket.id,
        author: "user",
        authorUserId: profile.id,
        body: input.body,
      });
      await tx
        .update(supportTickets)
        .set({ status: nextStatusAfterUserReply(ticket) })
        .where(eq(supportTickets.id, ticket.id));
    });
  } catch (err) {
    captureException(err, {
      area: "support",
      action: "user-follow-up",
      ticketId: ticket.id,
    });
    return { ok: false, message: "Couldn't send that — please try again." };
  }

  // Nudge the admin who owns it so a reopened thread doesn't sit unseen.
  if (ticket.assignedToUserId) {
    void createNotification({
      userId: ticket.assignedToUserId,
      kind: "support_reply",
      title: "A customer replied to their ticket",
      body: ticket.subject,
      href: `/admin/support/${ticket.id}`,
      dedupeKey: `support-followup:${ticket.id}:${Date.now()}`,
    });
  }

  log.info({ ticketId: ticket.id, userId: profile.id }, "support ticket follow-up posted");
  track({
    event: "support_ticket_follow_up",
    distinctId: profile.id,
    properties: { ticketId: ticket.id },
  });

  revalidatePath(`/account/support/${ticket.id}`);
  revalidatePath("/account/support");
  revalidatePath(`/admin/support/${ticket.id}`);
  revalidatePath("/admin/support");
  return { ok: true, message: "Sent — we'll pick it up from here." };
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
