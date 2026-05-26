import "server-only";

/**
 * Email providers.
 *
 *   ResendProvider  — real delivery (needs RESEND_API_KEY + a verified domain).
 *   PreviewProvider — dev default when no key: writes the rendered HTML to
 *                     .email-previews/ and logs the path, so every email is
 *                     inspectable locally without sending real mail.
 *
 * getEmailProvider() picks based on env. Swapping to AgentMail/SES later
 * (spec §13.3) is a new class implementing EmailProvider — no feature code
 * changes.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Resend } from "resend";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import type { EmailProvider, EmailResult, SendEmailInput } from "./types";

class ResendProvider implements EmailProvider {
  readonly name = "resend";
  private client: Resend;
  constructor(apiKey: string) {
    this.client = new Resend(apiKey);
  }
  async send(input: SendEmailInput): Promise<EmailResult> {
    const { data, error } = await this.client.emails.send({
      from: input.from ?? env.EMAIL_FROM,
      to: input.to,
      subject: input.subject,
      html: input.html,
      ...(input.text ? { text: input.text } : {}),
      ...(input.replyTo ? { replyTo: input.replyTo } : {}),
      ...(input.idempotencyKey ? { headers: { "Idempotency-Key": input.idempotencyKey } } : {}),
    });
    if (error) return { ok: false, error: error.message, provider: this.name };
    return { ok: true, id: data?.id ?? "unknown", provider: this.name };
  }
}

class PreviewProvider implements EmailProvider {
  readonly name = "preview";
  async send(input: SendEmailInput): Promise<EmailResult> {
    const dir = join(process.cwd(), ".email-previews");
    await mkdir(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = join(dir, `${stamp}__${input.template}.html`);
    const meta = `<!-- to: ${Array.isArray(input.to) ? input.to.join(", ") : input.to} | subject: ${input.subject} | kind: ${input.kind} -->\n`;
    await writeFile(file, meta + input.html, "utf8");
    log.info(
      { template: input.template, to: input.to, file, subject: input.subject },
      "email preview written (no RESEND_API_KEY)",
    );
    return { ok: true, id: file, provider: this.name };
  }
}

let cached: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (cached) return cached;
  cached = env.RESEND_API_KEY ? new ResendProvider(env.RESEND_API_KEY) : new PreviewProvider();
  return cached;
}
