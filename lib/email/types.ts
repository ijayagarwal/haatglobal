/**
 * Email types — the contract every provider implements.
 *
 * `kind` distinguishes transactional (order/auth — always sent, legally
 * exempt from marketing consent) from marketing (digests/promos — gated on
 * opt-in). The sender layer enforces this so a marketing email can never go
 * to someone who didn't opt in (DPDP §16.2 / GDPR).
 */

export type EmailKind = "transactional" | "marketing";

export type SendEmailInput = {
  to: string | string[];
  subject: string;
  /** Pre-rendered HTML (the send layer renders React Email → HTML). */
  html: string;
  /** Plain-text fallback (improves deliverability + accessibility). */
  text?: string;
  kind: EmailKind;
  /** Overrides the default from address for this kind. */
  from?: string;
  replyTo?: string;
  /** Dedupe key so retries / double-submits don't double-send. */
  idempotencyKey?: string;
  /** For logging/telemetry — which template produced this. */
  template: string;
};

export type EmailResult =
  | { ok: true; id: string; provider: string }
  | { ok: false; error: string; provider: string };

export interface EmailProvider {
  readonly name: string;
  send(input: SendEmailInput): Promise<EmailResult>;
}
