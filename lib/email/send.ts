import "server-only";

/**
 * sendEmail — the single entry point for outbound mail.
 *
 * Renders a React Email element to HTML + plain text, then hands off to the
 * active provider. CRUCIAL: it never throws. Email is a side-effect of flows
 * like signup/checkout; a mail failure must never break those. Failures are
 * logged and returned as { ok: false }.
 */

import { render } from "@react-email/render";
import type { ReactElement } from "react";
import { log } from "@/lib/log";
import { getEmailProvider } from "./providers";
import type { EmailKind, EmailResult } from "./types";

export type SendArgs = {
  to: string | string[];
  subject: string;
  react: ReactElement;
  kind: EmailKind;
  template: string;
  from?: string;
  replyTo?: string;
  idempotencyKey?: string;
};

export async function sendEmail(args: SendArgs): Promise<EmailResult> {
  const provider = getEmailProvider();
  try {
    const html = await render(args.react);
    const text = await render(args.react, { plainText: true });
    const result = await provider.send({
      to: args.to,
      subject: args.subject,
      html,
      text,
      kind: args.kind,
      template: args.template,
      from: args.from,
      replyTo: args.replyTo,
      idempotencyKey: args.idempotencyKey,
    });
    if (!result.ok) {
      log.error({ template: args.template, error: result.error }, "email send failed");
    }
    return result;
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log.error({ template: args.template, error }, "email render/send threw");
    return { ok: false, error, provider: provider.name };
  }
}
