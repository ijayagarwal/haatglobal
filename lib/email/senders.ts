import "server-only";

/**
 * Typed senders — the clean API feature code calls. Each maps a domain event
 * to a template + subject + recipient. Keeps templates and the send plumbing
 * out of action code.
 *
 * All current senders are transactional (welcome/auth/order). Marketing
 * senders (digests) will gate on the recipient's marketing_opt_in.
 */

import { WelcomeBuyer } from "@/emails/WelcomeBuyer";
import { WelcomeSeller } from "@/emails/WelcomeSeller";
import { env } from "@/lib/env";
import { sendEmail } from "./send";

const APP = env.NEXT_PUBLIC_APP_URL;

export function sendWelcomeBuyerEmail(to: string, name?: string) {
  return sendEmail({
    to,
    subject: "Welcome to haat",
    react: WelcomeBuyer({ name, shopUrl: APP }),
    kind: "transactional",
    template: "welcome-buyer",
    idempotencyKey: `welcome-buyer:${to}`,
  });
}

export function sendWelcomeSellerEmail(to: string, name?: string) {
  return sendEmail({
    to,
    subject: "Welcome to haat — let's set up your shop",
    react: WelcomeSeller({ name, continueUrl: `${APP}/seller/signup/business` }),
    kind: "transactional",
    template: "welcome-seller",
    idempotencyKey: `welcome-seller:${to}`,
  });
}
