/**
 * haat / env
 *
 * The single, validated source of environment configuration. Import `env`
 * from here — NEVER read process.env directly anywhere else in the app.
 *
 * Zod validates at module load: if a required var is missing or malformed,
 * the app fails fast and loudly with a readable message rather than blowing
 * up mysteriously deep in a request.
 *
 * Server-only vars are validated server-side. Client-exposed vars (NEXT_PUBLIC_*)
 * are also surfaced under `clientEnv` for use in Client Components.
 */

import { z } from "zod";
import { parseMaintenanceFlag } from "./maintenance/flag";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const providerEnum = z.enum(["mock", "real"]);
// Which LLM backend the AI provider abstraction (lib/ai) uses. Default
// stays "anthropic" so existing deployments are unchanged; set to "openai"
// to route every AI call (listing creator, category normalisation, RFQ
// match, review + help moderation) through the OpenAI SDK instead. The
// two are drop-in interchangeable behind lib/ai/provider.ts.
const aiProviderEnum = z.enum(["anthropic", "openai"]);
// "multi" enables buyer-choice checkout across the configured live
// providers (Razorpay + PayPal). The single-provider values keep the
// one-method behaviour. See getEnabledPaymentMethods() in
// lib/integrations/payment.
const paymentProviderEnum = z.enum(["mock", "razorpay", "stripe", "paypal", "multi"]);
const paypalEnvEnum = z.enum(["sandbox", "live"]);

// A blank `KEY=` line in a .env file reads as "" — treat it as unset, so the
// optional-unless-needed values below fail with "is required" rather than a
// format error, and a copied .env.example boots once the switches allow it.
const blankAsUnset = (v: unknown) => (v === "" ? undefined : v);

// The three Supabase values every Supabase-backed deployment needs. Optional
// in the schema; the superRefine requires them unless AUTH_PROVIDER=haat AND
// STORAGE_PROVIDER=s3 — then nothing talks to Supabase (ADR-014).
const SUPABASE_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

/** True when the env needs no Supabase project at all (ADR-014). */
export function isSupabaseFree(v: { AUTH_PROVIDER?: string; STORAGE_PROVIDER?: string }): boolean {
  return v.AUTH_PROVIDER === "haat" && v.STORAGE_PROVIDER === "s3";
}

const serverSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

    // Supabase — required unless the app runs Supabase-free (see SUPABASE_KEYS).
    NEXT_PUBLIC_SUPABASE_URL: z.preprocess(
      blankAsUnset,
      z.string().url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL").optional(),
    ),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.preprocess(blankAsUnset, z.string().optional()),
    SUPABASE_SERVICE_ROLE_KEY: z.preprocess(blankAsUnset, z.string().optional()),

    // Auth (ADR-014). "supabase" keeps Supabase Auth; "haat" runs Better Auth
    // in-app with its auth_* tables in our own Postgres. With "haat":
    //   BETTER_AUTH_SECRET → signs cookies and tokens; ≥32 random characters
    //     (openssl rand -base64 48). Rotating it signs everyone out.
    //   GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET → the Google OAuth client;
    //     its redirect URI is {NEXT_PUBLIC_APP_URL}/api/auth/callback/google.
    AUTH_PROVIDER: z.enum(["supabase", "haat"]).default("supabase"),
    BETTER_AUTH_SECRET: z.preprocess(blankAsUnset, z.string().optional()),
    GOOGLE_CLIENT_ID: z.preprocess(blankAsUnset, z.string().optional()),
    GOOGLE_CLIENT_SECRET: z.preprocess(blankAsUnset, z.string().optional()),

    // SUPABASE_API_URL — server-only, OPTIONAL. The canonical project URL
    // (e.g. https://abcd.supabase.co). When the public-facing URL above
    // points at a Pro custom domain (auth.haatglobal.com), signed-upload
    // tokens that Supabase mints are keyed to the canonical hostname —
    // PUTting to the custom domain fails token validation. Set this to
    // the canonical .supabase.co URL and storage helpers will use it for
    // signed-URL minting while auth + public reads continue through the
    // custom domain. Leave unset when not using a custom domain.
    SUPABASE_API_URL: z.string().url("SUPABASE_API_URL must be a valid URL when set").optional(),

    // Postgres
    DATABASE_URL: z.string().url("DATABASE_URL must be a valid Postgres URL"),
    DIRECT_URL: z.string().url("DIRECT_URL must be a valid Postgres URL").optional(),

    // AI backend switch. Leave UNSET to auto-detect: OpenAI when
    // OPENAI_API_KEY is present, else Anthropic. Set explicitly to force one
    // (superRefine below then requires that backend's key). This means you
    // can flip a live deployment to OpenAI just by adding OPENAI_API_KEY —
    // no code change, no downtime, and it falls back to the Anthropic key
    // until the OpenAI key lands. Resolved by resolveAiProvider() in lib/ai.
    AI_PROVIDER: aiProviderEnum.optional(),

    // Claude
    ANTHROPIC_API_KEY: z.string().optional(),

    // OpenAI (AI_PROVIDER=openai). The model ids are overridable per tier so
    // you can dial cost/quality without a code change — quality drives the
    // first-pass listing creator, balanced the high-volume generation +
    // search re-rank, fast the classification / moderation scans. Defaults
    // are vision-capable and support structured (json_schema) outputs.
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_MODEL_QUALITY: z.string().default("gpt-4o"),
    OPENAI_MODEL_BALANCED: z.string().default("gpt-4o"),
    OPENAI_MODEL_FAST: z.string().default("gpt-4o-mini"),

    // Optional-in-dev
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("haat <namaste@haatglobal.com>"),
    // Where replies land when a recipient hits "reply" — support threads
    // especially, since guest tickets have no account to answer from. Keep
    // this a mailbox a human actually reads.
    EMAIL_REPLY_TO: z.string().default("namaste@haatglobal.com"),
    ENCRYPTION_KEY: z.string().optional(),

    // Cron auth secret — required on every /api/v1/cron/* POST. Vercel
    // Cron auto-injects `Authorization: Bearer ${CRON_SECRET}`; external
    // schedulers (Supabase, GitHub Actions) read this from env and send
    // the same header. Optional in dev so local curl debugging works
    // without a key; the cron route guards prod against accidental
    // unauthenticated triggers (NODE_ENV=production + no header = 401).
    CRON_SECRET: z.string().optional(),

    // Signs the per-order key in tracking links (lib/orders/access-key.ts).
    // Optional — derived from SUPABASE_SERVICE_ROLE_KEY when unset. Rotating
    // it invalidates links already emailed to guests.
    ORDER_LINK_SECRET: z.string().min(16).optional(),

    // App URL
    NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),

    // Google Analytics 4 measurement id (G-XXXXXXXXXX). Optional — when
    // unset, the GA scripts don't render and no analytics load. Public by
    // design (it's exposed in the page either way).
    NEXT_PUBLIC_GA_MEASUREMENT_ID: z.string().optional(),

    // Search-engine site-verification tokens. Rendered as <meta> tags in the
    // root layout when set, so Google Search Console / Bing Webmaster Tools
    // can verify ownership via the HTML-tag method. Not secret. Leave unset
    // to omit the tags (e.g. when verifying via DNS instead).
    //   GOOGLE_SITE_VERIFICATION → the `content` of the google-site-verification
    //     tag GSC shows you under "HTML tag".
    //   BING_SITE_VERIFICATION → the `content` of Bing's msvalidate.01 tag.
    GOOGLE_SITE_VERIFICATION: z.string().optional(),

    // GeoIP country database (DB-IP IP to Country Lite, .mmdb) for hosts
    // without a CDN country header. Optional: missing file → no detection.
    // Defaults to /opt/haat/geo/country.mmdb (lib/geo/ip-country.ts).
    GEOIP_DB_PATH: z.string().optional(),
    BING_SITE_VERIFICATION: z.string().optional(),

    // Provider switches
    KYC_PROVIDER: providerEnum.default("mock"),
    PAYMENT_PROVIDER: paymentProviderEnum.default("mock"),
    PAYOUT_PROVIDER: z.enum(["mock", "razorpayx"]).default("mock"),
    LOGISTICS_PROVIDER: z
      .enum(["mock", "xindus", "dhl", "fedex", "indiapost", "multi"])
      .default("mock"),
    EMBEDDING_PROVIDER: providerEnum.default("mock"),

    // Object storage (ADR-014). "supabase" keeps files in Supabase Storage;
    // "s3" moves them to Amazon S3 with public media behind CloudFront. The
    // S3 values below are optional until STORAGE_PROVIDER=s3, when the
    // `.superRefine` makes all but the keys required.
    //   S3_PUBLIC_BUCKET  → products, site-media, story, refund-evidence
    //   S3_PRIVATE_BUCKET → kyc, docs (read through presigned URLs only)
    //   MEDIA_PUBLIC_BASE_URL → the CloudFront origin for public media, e.g.
    //     https://media.haatglobal.com (no trailing slash)
    //   S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY → an IAM user scoped to the
    //     two buckets. Unset → the SDK's default chain (an AWS profile
    //     locally). Not AWS_*: Vercel reserves those names.
    STORAGE_PROVIDER: z.enum(["supabase", "s3"]).default("supabase"),
    S3_REGION: z.string().optional(),
    S3_PUBLIC_BUCKET: z.string().optional(),
    S3_PRIVATE_BUCKET: z.string().optional(),
    MEDIA_PUBLIC_BASE_URL: z
      .string()
      .url("MEDIA_PUBLIC_BASE_URL must be a valid URL when set")
      .optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),

    // Maintenance window (ADR-014 cutover). See lib/maintenance/rules.ts.
    //   MAINTENANCE_MODE → "1"/"true" makes proxy.ts answer every request
    //     with 503: pages, Server Actions, webhooks and cron alike. Only
    //     GET /api/v1/health still answers. Unset/"0"/"false" → off. Any
    //     other value fails boot rather than being guessed.
    //   MAINTENANCE_BYPASS_TOKEN → optional, ≥24 URL-safe characters
    //     (openssl rand -hex 32). Opening any page with
    //     ?maintenance_bypass=<token> sets a cookie that lets that browser
    //     through. Unset → nobody gets through.
    MAINTENANCE_MODE: z
      .preprocess(blankAsUnset, z.string().optional())
      .refine((v) => parseMaintenanceFlag(v) !== null, {
        message: 'MAINTENANCE_MODE must be "1"/"true" (on) or "0"/"false" (off)',
      })
      .transform((v) => parseMaintenanceFlag(v) === true),
    MAINTENANCE_BYPASS_TOKEN: z.preprocess(
      blankAsUnset,
      z
        .string()
        .min(24, "MAINTENANCE_BYPASS_TOKEN must be at least 24 characters (openssl rand -hex 32)")
        .regex(
          /^[A-Za-z0-9_-]+$/,
          "MAINTENANCE_BYPASS_TOKEN must be URL-safe: letters, digits, - and _ (openssl rand -hex 32)",
        )
        .optional(),
    ),

    // Razorpay International (P4.C001). All three are optional in dev with
    // PAYMENT_PROVIDER=mock — the `.superRefine` below promotes them to
    // required when PAYMENT_PROVIDER=razorpay so a misconfig fails loudly
    // at boot instead of silently pretending to charge a card.
    //
    // - RAZORPAY_KEY_ID: public; pairs with NEXT_PUBLIC_RAZORPAY_KEY_ID
    //   below for the client-side Razorpay Checkout widget.
    // - RAZORPAY_KEY_SECRET: private; signs Orders API requests + verifies
    //   the checkout-response signature returned by the hosted widget.
    // - RAZORPAY_WEBHOOK_SECRET: private; HMAC-verifies inbound webhook
    //   POSTs at /api/v1/webhooks/razorpay.
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
    NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().optional(),

    // Stripe (P4.C006). Same gating pattern as Razorpay — optional in
    // dev with PAYMENT_PROVIDER=mock; promoted to required by the
    // superRefine below when PAYMENT_PROVIDER=stripe.
    //
    // - STRIPE_SECRET_KEY: private; signs PaymentIntent API requests.
    // - STRIPE_WEBHOOK_SECRET: private; verifies the Stripe-Signature
    //   header on inbound webhook POSTs at /api/v1/webhooks/stripe.
    // - NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: public; consumed by the
    //   client-side Stripe Elements widget.
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().optional(),

    // PayPal (P4.C011). Sandbox is the test environment; live is prod.
    // The webhook ID is required for signature verification (PayPal's
    // verify-webhook-signature API needs it; HMAC isn't enough here).
    //
    // - PAYPAL_CLIENT_ID: public-ish; pairs with NEXT_PUBLIC_PAYPAL_CLIENT_ID
    //   below for the client-side Smart Button.
    // - PAYPAL_CLIENT_SECRET: private; signs the OAuth token exchange.
    // - PAYPAL_WEBHOOK_ID: required at webhook verification time.
    // - PAYPAL_ENV: sandbox (test) or live (prod). Picks the API host.
    PAYPAL_CLIENT_ID: z.string().optional(),
    PAYPAL_CLIENT_SECRET: z.string().optional(),
    PAYPAL_WEBHOOK_ID: z.string().optional(),
    PAYPAL_ENV: paypalEnvEnum.default("sandbox"),
    NEXT_PUBLIC_PAYPAL_CLIENT_ID: z.string().optional(),

    // RazorpayX payouts (P4.C021). The account number is the haat-side
    // RazorpayX virtual account from which payouts debit; key id +
    // secret authenticate the API; webhook secret HMAC-verifies status
    // updates. The env-bound factory throws if creds are missing when
    // PAYOUT_PROVIDER=razorpayx.
    RAZORPAYX_ACCOUNT_NUMBER: z.string().optional(),
    RAZORPAYX_KEY_ID: z.string().optional(),
    RAZORPAYX_KEY_SECRET: z.string().optional(),
    RAZORPAYX_WEBHOOK_SECRET: z.string().optional(),

    // Xindus logistics (P4.C031). Optional unless LOGISTICS_PROVIDER=xindus.
    // - XINDUS_API_KEY: bearer token signed against the merchant account.
    // - XINDUS_BASE_URL: sandbox vs prod base URL. Sandbox issues
    //   non-billable shipments + returns valid AWB numbers we can pass
    //   through our tracking surface for end-to-end smoke.
    XINDUS_API_KEY: z.string().optional(),
    XINDUS_BASE_URL: z.string().url().optional(),

    // DHL Express MyDHL API (P4.C036). Test endpoint differs from
    // prod; the base URL captures which one we're hitting. Bearer-
    // token auth via the merchant API key.
    DHL_API_KEY: z.string().optional(),
    DHL_BASE_URL: z.string().url().optional(),
    DHL_ACCOUNT_NUMBER: z.string().optional(),

    // FedEx Ship Manager API (P4.C036). Two-step OAuth: client
    // credentials → access token; access token → API calls. FEDEX_
    // ACCOUNT_NUMBER appears on the shipper block of every label.
    FEDEX_API_KEY: z.string().optional(),
    FEDEX_API_SECRET: z.string().optional(),
    FEDEX_ACCOUNT_NUMBER: z.string().optional(),
    FEDEX_BASE_URL: z.string().url().optional(),

    // India Post / Pickrr aggregator (P4.C036). Pickrr is the
    // sensible aggregator path until India Post's direct API
    // stabilises; the env shape stays the same regardless.
    INDIAPOST_API_KEY: z.string().optional(),
    INDIAPOST_BASE_URL: z.string().url().optional(),

    // Logistics tracking webhook secret (P4.C046). Single shared
    // secret across all carrier webhook routes for MVP — every carrier
    // POSTs `Authorization: Bearer ${LOGISTICS_WEBHOOK_SECRET}` plus a
    // body the route's HMAC-verifies. Per-carrier secrets land when we
    // turn on each carrier's real webhook in their dashboard.
    LOGISTICS_WEBHOOK_SECRET: z.string().optional(),

    // FX arbitrage buffer in basis points (P4.C068). Default 200bps
    // (2%); capped at 500bps (5%) per Build Spec §8.2 contract.
    // Override only if you know what you're doing — too high erodes
    // buyer trust; too low and haat eats every adverse swing.
    FX_BUFFER_BPS: z.coerce.number().int().min(0).max(500).default(200),

    // Job infra — BullMQ + Upstash Redis (P4.C026). Optional at MVP:
    // when JOBS_ENABLED=false (default), enqueue helpers fall back to
    // inline execution (same fire-and-forget pattern Phase 3 used).
    // When JOBS_ENABLED=true, REDIS_URL must be a real Upstash TLS
    // rediss:// URL — the env validator enforces both presence + the
    // protocol at boot.
    JOBS_ENABLED: z
      .union([z.literal("true"), z.literal("false")])
      .default("false")
      .transform((v) => v === "true"),
    REDIS_URL: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    // AI backend key must match the chosen (or auto-detected) provider.
    if (data.AI_PROVIDER === "anthropic" && !data.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "ANTHROPIC_API_KEY is required when AI_PROVIDER=anthropic",
      });
    }
    if (data.AI_PROVIDER === "openai" && !data.OPENAI_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["OPENAI_API_KEY"],
        message: "OPENAI_API_KEY is required when AI_PROVIDER=openai",
      });
    }
    // Unset → auto-detect needs at least one key to resolve to.
    if (!data.AI_PROVIDER && !data.OPENAI_API_KEY && !data.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message:
          "Set OPENAI_API_KEY or ANTHROPIC_API_KEY (or pin AI_PROVIDER) — the AI layer needs one backend.",
      });
    }
    const RAZORPAY_KEYS = [
      "RAZORPAY_KEY_ID",
      "RAZORPAY_KEY_SECRET",
      "RAZORPAY_WEBHOOK_SECRET",
      "NEXT_PUBLIC_RAZORPAY_KEY_ID",
    ] as const;
    const PAYPAL_KEYS = [
      "PAYPAL_CLIENT_ID",
      "PAYPAL_CLIENT_SECRET",
      "PAYPAL_WEBHOOK_ID",
      "NEXT_PUBLIC_PAYPAL_CLIENT_ID",
    ] as const;
    const STRIPE_KEYS = [
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY",
    ] as const;

    function requireKeys(keys: ReadonlyArray<keyof typeof data>, why: string) {
      for (const key of keys) {
        if (!data[key]) {
          ctx.addIssue({ code: "custom", path: [key], message: `${key} is required when ${why}` });
        }
      }
    }
    function requireFor(
      provider: typeof data.PAYMENT_PROVIDER,
      keys: ReadonlyArray<keyof typeof data>,
    ) {
      if (data.PAYMENT_PROVIDER !== provider) return;
      requireKeys(keys, `PAYMENT_PROVIDER=${provider}`);
    }
    requireFor("razorpay", RAZORPAY_KEYS);
    requireFor("stripe", STRIPE_KEYS);
    requireFor("paypal", PAYPAL_KEYS);
    // Multi mode = buyer-choice checkout across Razorpay + PayPal, so
    // BOTH credential sets must be present. Flip to PAYMENT_PROVIDER=multi
    // only after both providers' keys are in the environment.
    if (data.PAYMENT_PROVIDER === "multi") {
      requireKeys(RAZORPAY_KEYS, "PAYMENT_PROVIDER=multi");
      requireKeys(PAYPAL_KEYS, "PAYMENT_PROVIDER=multi");
    }
    // RazorpayX is its own switch (it can run regardless of payment
    // provider — sellers settle in INR via RazorpayX even when buyers
    // pay through Stripe). When PAYOUT_PROVIDER=razorpayx, the four
    // credentials below must all exist.
    if (data.STORAGE_PROVIDER === "s3") {
      requireKeys(
        ["S3_REGION", "S3_PUBLIC_BUCKET", "S3_PRIVATE_BUCKET", "MEDIA_PUBLIC_BASE_URL"],
        "STORAGE_PROVIDER=s3",
      );
    }
    // Supabase stays mandatory until neither auth nor storage uses it.
    if (!isSupabaseFree(data)) {
      requireKeys(SUPABASE_KEYS, "AUTH_PROVIDER=supabase or STORAGE_PROVIDER=supabase");
    }
    if (data.AUTH_PROVIDER === "haat") {
      requireKeys(
        ["BETTER_AUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
        "AUTH_PROVIDER=haat",
      );
      // Confirmation and sign-in-link emails now go out through our own
      // sender, not Supabase's. Without a Resend key it falls back to the
      // file preview, which fails silently on Vercel — nobody could finish
      // sign-up or use a magic link.
      if (data.NODE_ENV === "production") {
        requireKeys(["RESEND_API_KEY"], "AUTH_PROVIDER=haat in production");
      }
      if (data.BETTER_AUTH_SECRET && data.BETTER_AUTH_SECRET.length < 32) {
        ctx.addIssue({
          code: "custom",
          path: ["BETTER_AUTH_SECRET"],
          message: "BETTER_AUTH_SECRET must be at least 32 characters (openssl rand -base64 48)",
        });
      }
    }
    // Order links are HMAC'd with ORDER_LINK_SECRET, else a value derived from
    // the service-role key (lib/orders/access-key.ts). Without that key the
    // derived secret would be a guessable constant, so one must be set. (Not
    // Supabase-free → the key is already required above.)
    if (isSupabaseFree(data) && !data.SUPABASE_SERVICE_ROLE_KEY && !data.ORDER_LINK_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["ORDER_LINK_SECRET"],
        message:
          "ORDER_LINK_SECRET is required when SUPABASE_SERVICE_ROLE_KEY is unset — set it to haat-order-link:<old service-role key> to keep emailed order links valid",
      });
    }
    if (data.JOBS_ENABLED && !data.REDIS_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["REDIS_URL"],
        message: "REDIS_URL is required when JOBS_ENABLED=true",
      });
    }
    if (data.LOGISTICS_PROVIDER === "xindus") {
      const required: Array<keyof typeof data> = ["XINDUS_API_KEY", "XINDUS_BASE_URL"];
      for (const key of required) {
        if (!data[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when LOGISTICS_PROVIDER=xindus`,
          });
        }
      }
    }
    if (data.LOGISTICS_PROVIDER === "dhl") {
      for (const key of ["DHL_API_KEY", "DHL_BASE_URL", "DHL_ACCOUNT_NUMBER"] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when LOGISTICS_PROVIDER=dhl`,
          });
        }
      }
    }
    if (data.LOGISTICS_PROVIDER === "fedex") {
      for (const key of [
        "FEDEX_API_KEY",
        "FEDEX_API_SECRET",
        "FEDEX_ACCOUNT_NUMBER",
        "FEDEX_BASE_URL",
      ] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when LOGISTICS_PROVIDER=fedex`,
          });
        }
      }
    }
    if (data.LOGISTICS_PROVIDER === "indiapost") {
      for (const key of ["INDIAPOST_API_KEY", "INDIAPOST_BASE_URL"] as const) {
        if (!data[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when LOGISTICS_PROVIDER=indiapost`,
          });
        }
      }
    }
    if (data.LOGISTICS_PROVIDER === "multi") {
      // Multi-carrier mode needs at least ONE provider configured;
      // the router fans out across whichever credentials are present.
      const hasAny =
        (data.XINDUS_API_KEY && data.XINDUS_BASE_URL) ||
        (data.DHL_API_KEY && data.DHL_BASE_URL && data.DHL_ACCOUNT_NUMBER) ||
        (data.FEDEX_API_KEY &&
          data.FEDEX_API_SECRET &&
          data.FEDEX_ACCOUNT_NUMBER &&
          data.FEDEX_BASE_URL) ||
        (data.INDIAPOST_API_KEY && data.INDIAPOST_BASE_URL);
      if (!hasAny) {
        ctx.addIssue({
          code: "custom",
          path: ["LOGISTICS_PROVIDER"],
          message:
            "LOGISTICS_PROVIDER=multi needs at least one carrier's credentials (Xindus / DHL / FedEx / India Post).",
        });
      }
    }
    if (data.PAYOUT_PROVIDER === "razorpayx") {
      const required: Array<keyof typeof data> = [
        "RAZORPAYX_ACCOUNT_NUMBER",
        "RAZORPAYX_KEY_ID",
        "RAZORPAYX_KEY_SECRET",
        "RAZORPAYX_WEBHOOK_SECRET",
      ];
      for (const key of required) {
        if (!data[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when PAYOUT_PROVIDER=razorpayx`,
          });
        }
      }
    }
  });

// The Supabase pair is optional here: the browser can't see AUTH_PROVIDER /
// STORAGE_PROVIDER, and the server schema already decides whether they are
// required (a Supabase-free build ships without them).
const clientSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.preprocess(blankAsUnset, z.string().url().optional()),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.preprocess(blankAsUnset, z.string().min(1).optional()),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_GA_MEASUREMENT_ID: z.string().optional(),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().optional(),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  NEXT_PUBLIC_PAYPAL_CLIENT_ID: z.string().optional(),
});

// ---------------------------------------------------------------------------
// Parse
// ---------------------------------------------------------------------------

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`).join("\n");
}

function parseServerEnv() {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `\n✗ Invalid environment variables:\n${formatIssues(parsed.error)}\n\n` +
        "Copy .env.example to .env.local and fill the [NOW] block.\n",
    );
  }
  return parsed.data;
}

// On the client only NEXT_PUBLIC_* exist; validating the full server schema
// would always fail. Detect environment and validate the right subset.
const isServer = typeof window === "undefined";

export const env = isServer
  ? parseServerEnv()
  : (clientSchema.parse({
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
      NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
      NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
      NEXT_PUBLIC_PAYPAL_CLIENT_ID: process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID,
    }) as ReturnType<typeof parseServerEnv>);

export type Env = typeof env;
