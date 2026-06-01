/**
 * POST /api/v1/webhooks/logistics/[carrier] — Plan P4.C046.
 *
 * Single dynamic route handling tracking-event webhooks from every
 * supported carrier (dhl | fedex | indiapost | xindus | mock). Each
 * carrier POSTs:
 *   • headers — Authorization: Bearer ${LOGISTICS_WEBHOOK_SECRET}
 *               + X-Haat-Signature: hex(HMAC-SHA256(rawBody, secret))
 *   • body    — canonical JSON: { awb: string, events: TrackingEvent[] }
 *
 * The MVP signature surface is a single shared secret across carriers
 * because the real-world carrier signatures vary per provider (DHL
 * uses an HMAC on a specific subset of headers, FedEx pre-signs JWS,
 * Xindus uses a webhook-secret query param). Per-carrier signature
 * verification lands per real-integration runbook; until then, the
 * shared secret + HMAC over the body is the durable contract.
 *
 * Idempotency: the underlying `applyTrackingEvents` upserts by
 * (at, status) pair so duplicate deliveries don't double-append the
 * audit trail and out-of-order events don't regress state.
 *
 * Status codes:
 *   • 200 — applied OR already-applied (idempotent success)
 *   • 401 — bad / missing signature OR auth
 *   • 404 — known carrier, unknown AWB
 *   • 422 — malformed body
 *   • 503 — disabled in env (no secret + production)
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import type { CarrierName } from "@/lib/integrations/logistics/types";
import { log } from "@/lib/log";
import { captureException } from "@/lib/observability/capture";
import { parseWebhookPayload } from "@/lib/shipments/tracking-events";
import { applyTrackingEvents } from "@/lib/shipments/webhook-handler";

export const dynamic = "force-dynamic";

const CARRIERS: ReadonlySet<CarrierName> = new Set<CarrierName>([
  "dhl",
  "fedex",
  "indiapost",
  "xindus",
  "mock",
]);

const SIGNATURE_HEADER = "x-haat-signature";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ carrier: string }> },
): Promise<NextResponse> {
  const { carrier } = await params;
  if (!CARRIERS.has(carrier as CarrierName)) {
    return NextResponse.json({ error: "unknown_carrier" }, { status: 404 });
  }

  const secret = env.LOGISTICS_WEBHOOK_SECRET;
  if (!secret) {
    if (env.NODE_ENV === "production") {
      log.warn({ carrier }, "logistics webhook hit without LOGISTICS_WEBHOOK_SECRET");
      return NextResponse.json({ error: "webhook_disabled" }, { status: 503 });
    }
    // Dev convenience: no secret = no verification. Same pattern as
    // CRON_SECRET so local curl debugging works.
  }

  const rawBody = await req.text();

  // Two-factor auth on the webhook:
  //   • bearer token in Authorization (cheap pre-filter against
  //     random internet noise)
  //   • HMAC over the body (proves the caller knows the secret AND
  //     hasn't tampered with the payload)
  if (secret && !authorised(req, secret)) {
    log.warn({ carrier }, "logistics webhook auth rejected");
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }

  if (secret) {
    const sig = req.headers.get(SIGNATURE_HEADER);
    if (!sig || !verifyHmac(rawBody, sig, secret)) {
      log.warn({ carrier, hasSignature: sig !== null }, "logistics webhook signature mismatch");
      return NextResponse.json({ error: "bad_signature" }, { status: 401 });
    }
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "malformed_body" }, { status: 422 });
  }

  const parsed = parseWebhookPayload(parsedJson);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.message }, { status: 422 });
  }

  try {
    const result = await applyTrackingEvents({
      carrier: carrier as CarrierName,
      awb: parsed.payload.awb,
      events: parsed.payload.events,
    });
    if (!result.ok) {
      if (result.reason === "not_found") {
        return NextResponse.json({ error: result.message }, { status: 404 });
      }
      return NextResponse.json({ error: result.message }, { status: 500 });
    }
    return NextResponse.json(
      {
        ok: true,
        shipmentId: result.shipmentId,
        status: result.finalStatus,
        advanced: result.advanced,
      },
      { status: 200 },
    );
  } catch (err) {
    captureException(err, { tags: { area: "webhook", provider: "logistics", carrier } });
    // 500 → carrier retries — desirable when our DB blips, since
    // events landing twice is harmless (idempotent).
    return NextResponse.json({ error: "internal_error" }, { status: 500 });
  }
}

function authorised(req: NextRequest, secret: string): boolean {
  const header = req.headers.get("authorization");
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  if (header.length !== expected.length) return false;
  return header === expected;
}

function verifyHmac(rawBody: string, sigHex: string, secret: string): boolean {
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  if (sigHex.length !== expected.length) return false;
  try {
    return timingSafeEqual(Buffer.from(sigHex, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}
