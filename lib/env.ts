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

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const providerEnum = z.enum(["mock", "real"]);

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: z.string().url("NEXT_PUBLIC_SUPABASE_URL must be a valid URL"),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1, "NEXT_PUBLIC_SUPABASE_ANON_KEY is required"),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, "SUPABASE_SERVICE_ROLE_KEY is required"),

  // Postgres
  DATABASE_URL: z.string().url("DATABASE_URL must be a valid Postgres URL"),
  DIRECT_URL: z.string().url("DIRECT_URL must be a valid Postgres URL").optional(),

  // Claude
  ANTHROPIC_API_KEY: z.string().min(1, "ANTHROPIC_API_KEY is required"),

  // Optional-in-dev
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("haat <jay@ganges.world>"),
  ENCRYPTION_KEY: z.string().optional(),

  // App URL
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),

  // Provider switches
  KYC_PROVIDER: providerEnum.default("mock"),
  PAYMENT_PROVIDER: providerEnum.default("mock"),
  LOGISTICS_PROVIDER: providerEnum.default("mock"),
  EMBEDDING_PROVIDER: providerEnum.default("mock"),
});

const clientSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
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
    }) as ReturnType<typeof parseServerEnv>);

export type Env = typeof env;
