import "server-only";

/**
 * Auth email senders for AUTH_PROVIDER=haat (ADR-014). Better Auth hands us
 * the link; we send it through Resend like every other transactional email.
 *
 * No idempotency key: each request mints a new single-use link, and a resend
 * is exactly what the user asked for. sendEmail never throws, so a mail
 * outage surfaces as "no email arrived" rather than a broken sign-in page.
 *
 * Deliberately imports only ./send (not ./senders) so lib/auth can depend on
 * it without an import cycle through lib/orders → lib/auth/session.
 */

import { sendEmail } from "./send";
import { AuthLinkEmail } from "./templates/AuthLink";

export function sendConfirmEmail(to: string, url: string) {
  return sendEmail({
    to,
    subject: "Confirm your email for haat",
    react: AuthLinkEmail({ kind: "confirm-email", url }),
    kind: "transactional",
    template: "auth-confirm-email",
  });
}

export function sendMagicLinkEmail(to: string, url: string) {
  return sendEmail({
    to,
    subject: "Your haat sign-in link",
    react: AuthLinkEmail({ kind: "magic-link", url }),
    kind: "transactional",
    template: "auth-magic-link",
  });
}
