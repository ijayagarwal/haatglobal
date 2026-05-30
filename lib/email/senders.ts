import "server-only";

/**
 * Typed senders — the clean API feature code calls. Each maps a domain event
 * to a template + subject + recipient. Keeps templates and the send plumbing
 * out of action code.
 *
 * All current senders are transactional (welcome/auth/order). Marketing
 * senders (digests) will gate on the recipient's marketing_opt_in.
 */

import { SellerSignupComplete } from "@/emails/SellerSignupComplete";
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

export function sendSellerSignupCompleteEmail({
  to,
  sellerId,
  name,
  tierLabel,
  nextHint,
}: {
  to: string;
  sellerId: string;
  name?: string;
  tierLabel: string;
  nextHint?: string | null;
}) {
  return sendEmail({
    to,
    subject: `Your shop is live on haat — current tier: ${tierLabel}`,
    react: SellerSignupComplete({
      name,
      tierLabel,
      nextHint,
      dashboardUrl: `${APP}/seller`,
      firstListingUrl: `${APP}/seller/listings/new`,
    }),
    kind: "transactional",
    template: "seller-signup-complete",
    // Key on sellerId not email so the email is sent at most once per seller
    // even if they change email later. Refreshes on /signup/complete won't
    // re-send because the page also guards via onboardingCompletedAt.
    idempotencyKey: `seller-signup-complete:${sellerId}`,
  });
}
